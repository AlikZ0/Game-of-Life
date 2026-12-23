import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  BillingProvider,
  Prisma,
  Subscription,
  SubscriptionStatus,
  SubscriptionTier,
} from '@prisma/client';
import Stripe from 'stripe';
import { isUniqueViolation } from '../../../common/errors/prisma-errors';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { LockService } from '../../../infra/redis/lock.service';
import {
  AppleReceiptVerifier,
  GoogleReceiptVerifier,
  ReceiptVerifier,
  VerifiedReceipt,
} from '../infrastructure/receipt-verifier';

export interface CheckoutResult {
  configured: boolean;
  url?: string;
  message?: string;
}

interface SubscriptionChange {
  provider?: BillingProvider;
  tier?: SubscriptionTier;
  status?: SubscriptionStatus;
  externalId?: string;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
}

const DAY_MS = 86400000;
/** Renewals may arrive a little after the period ends. */
export const RENEWAL_GRACE_MS = DAY_MS;
const REVERIFY_BATCH = 200;

/**
 * Manages Premium subscriptions: Stripe Checkout + webhooks on the web, store
 * receipts on mobile. Every provider is optional; without its credentials the
 * matching endpoint says so and the rest of the API works as usual.
 */
@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);
  private readonly stripe: Stripe | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly appleVerifier: AppleReceiptVerifier,
    private readonly googleVerifier: GoogleReceiptVerifier,
    private readonly locks: LockService,
  ) {
    const key = this.config.get<string>('billing.stripeSecretKey');
    this.stripe = key
      ? new Stripe(key, { apiVersion: '2024-04-10' as Stripe.LatestApiVersion })
      : null;
  }

  // ── Status ──────────────────────────────────────────────

  /** Current subscription for a user (FREE / ACTIVE if there is none). */
  async getStatus(userId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    const premium = this.grantsPremium(sub);
    return {
      tier: premium ? SubscriptionTier.PREMIUM : SubscriptionTier.FREE,
      status:
        sub?.tier === SubscriptionTier.PREMIUM &&
        !premium &&
        sub.status === SubscriptionStatus.ACTIVE
          ? SubscriptionStatus.EXPIRED
          : (sub?.status ?? SubscriptionStatus.ACTIVE),
      provider: sub?.provider ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    };
  }

  /** True while the user holds a paid, unexpired Premium subscription. */
  async isPremium(userId: string): Promise<boolean> {
    const sub = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    return this.grantsPremium(sub);
  }

  private grantsPremium(sub: Subscription | null, now = new Date()): boolean {
    if (!sub || sub.tier !== SubscriptionTier.PREMIUM) return false;
    if (
      sub.status !== SubscriptionStatus.ACTIVE &&
      sub.status !== SubscriptionStatus.TRIALING
    ) {
      return false;
    }
    // The end is unknown only between checkout and the first Stripe event.
    return (
      !sub.currentPeriodEnd ||
      sub.currentPeriodEnd.getTime() + RENEWAL_GRACE_MS > now.getTime()
    );
  }

  // ── Mobile receipts ─────────────────────────────────────

  /**
   * Redeem a mobile in-app-purchase receipt: verify it with the store, then
   * bind the purchase to this account. One purchase serves one account only.
   */
  async redeemReceipt(
    userId: string,
    provider: BillingProvider,
    receipt: string,
  ) {
    const verified = await this.verifierFor(provider).verify(receipt);

    const owner = await this.prisma.subscription.findUnique({
      where: {
        provider_externalId: { provider, externalId: verified.externalId },
      },
      select: { userId: true },
    });
    if (owner && owner.userId !== userId) {
      throw new ConflictException('This purchase belongs to another account');
    }

    // An old receipt must not switch off a subscription bought elsewhere.
    const current = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    const samePurchase =
      current?.provider === provider &&
      current.externalId === verified.externalId;
    if (!verified.isActive && !samePurchase && this.grantsPremium(current)) {
      return this.getStatus(userId);
    }

    const data = {
      provider,
      externalId: verified.externalId,
      receipt,
      ...this.receiptState(verified),
    };
    try {
      await this.prisma.subscription.upsert({
        where: { userId },
        update: data,
        create: { userId, ...data },
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('This purchase belongs to another account');
      }
      throw e;
    }
    return this.getStatus(userId);
  }

  private receiptState(verified: VerifiedReceipt) {
    return {
      tier: verified.isActive
        ? SubscriptionTier.PREMIUM
        : SubscriptionTier.FREE,
      status: verified.isActive
        ? SubscriptionStatus.ACTIVE
        : SubscriptionStatus.EXPIRED,
      currentPeriodEnd: verified.expiresAt,
      lastVerifiedAt: new Date(),
    };
  }

  private verifierFor(provider: BillingProvider): ReceiptVerifier {
    switch (provider) {
      case BillingProvider.APPLE_IAP:
        return this.appleVerifier;
      case BillingProvider.GOOGLE_PLAY:
        return this.googleVerifier;
      default:
        throw new BadRequestException(`Unsupported IAP provider: ${provider}`);
    }
  }

  /**
   * Ask the stores again about mobile subscriptions: daily to notice refunds
   * and cancellations, hourly around the end of the period to pick up renewals.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async reverifyReceipts(): Promise<void> {
    await this.locks.withLock('billing:reverify', 55 * 60 * 1000, async () => {
      const now = Date.now();
      const due = await this.prisma.subscription.findMany({
        where: {
          provider: {
            in: [BillingProvider.APPLE_IAP, BillingProvider.GOOGLE_PLAY],
          },
          tier: SubscriptionTier.PREMIUM,
          receipt: { not: null },
          OR: [
            { lastVerifiedAt: null },
            { lastVerifiedAt: { lt: new Date(now - DAY_MS) } },
            {
              currentPeriodEnd: { lt: new Date(now) },
              lastVerifiedAt: { lt: new Date(now - DAY_MS / 24) },
            },
          ],
        },
        orderBy: { lastVerifiedAt: { sort: 'asc', nulls: 'first' } },
        take: REVERIFY_BATCH,
      });
      for (const sub of due) {
        try {
          const verified = await this.verifierFor(sub.provider!).verify(
            sub.receipt!,
          );
          await this.prisma.subscription.update({
            where: { id: sub.id },
            data: this.receiptState(verified),
          });
        } catch (err) {
          // The stored period end still applies, so access can't outlive it.
          this.logger.warn(`Re-verification of ${sub.id} failed: ${err}`);
          await this.prisma.subscription.update({
            where: { id: sub.id },
            data: { lastVerifiedAt: new Date() },
          });
        }
      }
    });
  }

  // ── Stripe ──────────────────────────────────────────────

  /**
   * Create a Stripe Checkout Session for the Premium plan and return its URL.
   * Falls back to a clear message when billing isn't configured.
   */
  async createCheckoutSession(
    userId: string,
    email: string,
  ): Promise<CheckoutResult> {
    if (await this.isPremium(userId)) {
      throw new ConflictException('Premium is already active');
    }
    if (!this.stripe) {
      return {
        configured: false,
        message: 'Billing is not configured on this environment',
      };
    }
    const priceId = this.config.get<string>('billing.stripePremiumPriceId');
    if (!priceId) {
      return { configured: false, message: 'Premium price is not configured' };
    }

    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: userId,
      metadata: { userId },
      // Stamp the userId onto the Subscription object too, so the
      // customer.subscription.* / invoice.* events can be linked back to the
      // user directly instead of relying on event ordering.
      subscription_data: { metadata: { userId } },
      success_url: this.config.getOrThrow<string>('billing.stripeSuccessUrl'),
      cancel_url: this.config.getOrThrow<string>('billing.stripeCancelUrl'),
    });
    return { configured: true, url: session.url ?? undefined };
  }

  /**
   * Stop renewing. Premium stays until the paid period ends. Store purchases
   * can only be cancelled by the user in the store itself.
   */
  async cancel(userId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    if (!sub || !this.grantsPremium(sub)) {
      throw new NotFoundException('No active subscription');
    }
    if (sub.provider !== BillingProvider.STRIPE || !sub.externalId) {
      throw new BadRequestException(
        'Manage this subscription in the App Store or Google Play',
      );
    }
    if (!this.stripe) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    await this.stripe.subscriptions.update(sub.externalId, {
      cancel_at_period_end: true,
    });
    await this.prisma.subscription.update({
      where: { userId },
      data: { cancelAtPeriodEnd: true },
    });
    return this.getStatus(userId);
  }

  /** End billing at once; used when the account is being deleted. */
  async terminate(userId: string): Promise<void> {
    const sub = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    if (
      sub?.provider !== BillingProvider.STRIPE ||
      !sub.externalId ||
      sub.status === SubscriptionStatus.CANCELLED ||
      sub.status === SubscriptionStatus.EXPIRED
    ) {
      return;
    }
    if (!this.stripe) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    await this.stripe.subscriptions.cancel(sub.externalId);
  }

  /**
   * Handle a Stripe webhook. Only events with a valid signature over the raw
   * body are accepted; anything else gets a 400. The processed-event record and
   * its effect are committed together, so a failure makes Stripe redeliver.
   */
  async handleWebhook(rawBody: Buffer | undefined, signature?: string) {
    const secret = this.config.get<string>('billing.stripeWebhookSecret');
    if (!this.stripe || !secret) {
      throw new ServiceUnavailableException('Billing is not configured');
    }
    if (!rawBody || !signature) {
      throw new BadRequestException('Missing signature');
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch (err) {
      this.logger.warn(`Webhook rejected: ${String(err)}`);
      throw new BadRequestException('Invalid signature');
    }

    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.processedWebhookEvent.createMany({
        data: [{ id: event.id, provider: 'stripe', type: event.type }],
        skipDuplicates: true,
      });
      if (claimed.count === 0) {
        return { received: true, handled: false, duplicate: true };
      }
      await this.dispatch(tx, event);
      return { received: true, handled: true };
    });
  }

  /** Route a verified Stripe event to the right subscription mutation. */
  private async dispatch(
    tx: Prisma.TransactionClient,
    event: Stripe.Event,
  ): Promise<void> {
    const at = new Date(event.created * 1000);
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const userId = session.client_reference_id ?? session.metadata?.userId;
        const externalId = this.idOf(session.subscription);
        // Delayed payment methods complete checkout before the money arrives;
        // the subscription events follow once it does.
        if (!userId || !externalId || session.payment_status === 'unpaid') {
          return;
        }
        return this.apply(tx, at, externalId, userId, {
          tier: SubscriptionTier.PREMIUM,
          status: SubscriptionStatus.ACTIVE,
        });
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object;
        const status = this.mapStatus(sub.status);
        const paid =
          status === SubscriptionStatus.ACTIVE ||
          status === SubscriptionStatus.TRIALING;
        return this.apply(tx, at, sub.id, sub.metadata?.userId, {
          tier: paid ? SubscriptionTier.PREMIUM : SubscriptionTier.FREE,
          status,
          currentPeriodEnd: new Date(sub.current_period_end * 1000),
          cancelAtPeriodEnd: sub.cancel_at_period_end,
        });
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        return this.apply(tx, at, sub.id, sub.metadata?.userId, {
          tier: SubscriptionTier.FREE,
          status: SubscriptionStatus.CANCELLED,
          cancelAtPeriodEnd: false,
        });
      }
      case 'invoice.payment_succeeded': {
        // Recurring renewal: confirm Premium and roll the period forward.
        const invoice = event.data.object;
        const externalId = this.idOf(invoice.subscription);
        if (!externalId) return;
        const periodEnd = Math.max(
          0,
          ...(invoice.lines?.data ?? []).map((l) => l.period?.end ?? 0),
        );
        return this.apply(
          tx,
          at,
          externalId,
          invoice.subscription_details?.metadata?.userId,
          {
            tier: SubscriptionTier.PREMIUM,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodEnd: periodEnd
              ? new Date(periodEnd * 1000)
              : undefined,
          },
        );
      }
      case 'invoice.payment_failed': {
        // Stripe keeps retrying and sends subscription.deleted if it gives up.
        const externalId = this.idOf(event.data.object.subscription);
        if (!externalId) return;
        return this.apply(tx, at, externalId, undefined, {
          status: SubscriptionStatus.PAST_DUE,
        });
      }
      default:
        this.logger.debug(`Unhandled Stripe event: ${event.type}`);
    }
  }

  /**
   * Write a change that Stripe reported about subscription `externalId`. The
   * user comes from the metadata stamped at checkout, else from the stored id.
   * Events older than what is already applied are skipped, and an event about a
   * replaced subscription can't switch off the current one.
   */
  private async apply(
    tx: Prisma.TransactionClient,
    at: Date,
    externalId: string,
    userId: string | null | undefined,
    change: SubscriptionChange,
  ): Promise<void> {
    const existing =
      (await tx.subscription.findUnique({
        where: {
          provider_externalId: { provider: BillingProvider.STRIPE, externalId },
        },
      })) ??
      (userId ? await tx.subscription.findUnique({ where: { userId } }) : null);
    const grants = change.tier === SubscriptionTier.PREMIUM;

    if (!existing) {
      const known =
        userId && (await tx.user.count({ where: { id: userId } })) > 0;
      if (!known) {
        this.logger.warn(`No account for Stripe subscription ${externalId}`);
        return;
      }
      await tx.subscription.create({
        data: {
          userId,
          ...change,
          provider: BillingProvider.STRIPE,
          externalId,
          lastEventAt: at,
        },
      });
      return;
    }

    const same =
      existing.provider === BillingProvider.STRIPE &&
      existing.externalId === externalId;
    if (same && existing.lastEventAt && existing.lastEventAt > at) return;
    if (!same && !grants && this.grantsPremium(existing)) return;

    await tx.subscription.update({
      where: { id: existing.id },
      data: {
        ...change,
        // Moving to another subscription drops what belonged to the old one.
        ...(same
          ? {}
          : {
              currentPeriodEnd: change.currentPeriodEnd ?? null,
              cancelAtPeriodEnd: change.cancelAtPeriodEnd ?? false,
              receipt: null,
              lastVerifiedAt: null,
            }),
        provider: BillingProvider.STRIPE,
        externalId,
        lastEventAt: at,
      },
    });
  }

  private idOf(ref: string | { id: string } | null | undefined): string | null {
    return typeof ref === 'string' ? ref : (ref?.id ?? null);
  }

  private mapStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
    switch (status) {
      case 'active':
        return SubscriptionStatus.ACTIVE;
      case 'trialing':
        return SubscriptionStatus.TRIALING;
      case 'past_due':
      case 'unpaid':
        return SubscriptionStatus.PAST_DUE;
      case 'canceled':
        return SubscriptionStatus.CANCELLED;
      default:
        return SubscriptionStatus.EXPIRED;
    }
  }
}
