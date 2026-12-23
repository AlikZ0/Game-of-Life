import { randomUUID } from 'crypto';
import Stripe from 'stripe';
import { SubscriptionService } from '../src/modules/monetization/application/subscription.service';
import { AppleReceiptVerifier } from '../src/modules/monetization/infrastructure/receipt-verifier';
import { Player, TestApp } from './support/app';

const stripe = new Stripe('sk_test_e2e');
const secret = 'whsec_e2e';
const seconds = (ms: number) => Math.floor(ms / 1000);
const MONTH = 30 * 86400000;

describe('Billing (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await TestApp.start();
  });
  afterAll(() => t.close());

  function send(payload: string, signature?: string) {
    const req = t
      .call('post', '/subscription/webhook')
      .set('Content-Type', 'application/json');
    if (signature) req.set('stripe-signature', signature);
    return req.send(payload);
  }

  function event(type: string, object: object, options: object = {}) {
    const payload = JSON.stringify({
      id: `evt_${randomUUID()}`,
      object: 'event',
      type,
      created: seconds(Date.now()),
      data: { object },
      ...options,
    });
    return send(
      payload,
      stripe.webhooks.generateTestHeaderString({ payload, secret }),
    );
  }

  const checkout = (p: Player, id: string, options: object = {}) =>
    event('checkout.session.completed', {
      client_reference_id: p.userId,
      subscription: id,
      payment_status: 'paid',
      ...options,
    });
  const subscription = (
    p: Player,
    id: string,
    status: string,
    options: object = {},
  ) =>
    event(
      status === 'canceled'
        ? 'customer.subscription.deleted'
        : 'customer.subscription.updated',
      {
        id,
        status,
        metadata: { userId: p.userId },
        current_period_end: seconds(Date.now() + MONTH),
        cancel_at_period_end: false,
      },
      options,
    );
  const tier = async (p: Player) =>
    (await p.call('get', '/subscription').expect(200)).body.data.tier;

  it('accepts only correctly signed webhooks', async () => {
    const p = await t.player();
    const payload = JSON.stringify({
      id: 'evt_x',
      type: 'checkout.session.completed',
      data: { object: { client_reference_id: p.userId, subscription: 's' } },
    });
    await send(payload).expect(400);
    await send(payload, 't=1,v1=00').expect(400);
    const other = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_other',
    });
    await send(payload, other).expect(400);
    expect(await tier(p)).toBe('FREE');
  });

  it('follows a subscription from checkout to cancellation', async () => {
    const p = await t.player();
    const id = `sub_${randomUUID()}`;
    await checkout(p, id).expect(200);
    expect(await tier(p)).toBe('PREMIUM');
    await p.call('post', '/subscription/checkout').expect(409);

    await subscription(p, id, 'active').expect(200);
    await event('invoice.payment_failed', { subscription: id }).expect(200);
    expect(await tier(p)).toBe('FREE');
    await event('invoice.payment_succeeded', {
      subscription: id,
      lines: { data: [{ period: { end: seconds(Date.now() + MONTH) } }] },
    }).expect(200);
    expect(await tier(p)).toBe('PREMIUM');
    await subscription(p, id, 'canceled').expect(200);
    expect(await tier(p)).toBe('FREE');
  });

  it('waits for the money before granting Premium', async () => {
    const p = await t.player();
    await checkout(p, `sub_${randomUUID()}`, {
      payment_status: 'unpaid',
    }).expect(200);
    expect(await tier(p)).toBe('FREE');
  });

  it('handles redelivered and late events', async () => {
    const p = await t.player();
    const id = `sub_${randomUUID()}`;
    const eventId = `evt_${randomUUID()}`;
    await subscription(p, id, 'active', { id: eventId }).expect(200);
    const again = await subscription(p, id, 'canceled', { id: eventId });
    expect(again.body.data).toMatchObject({ duplicate: true });
    expect(await tier(p)).toBe('PREMIUM');

    await subscription(p, id, 'canceled').expect(200);
    const created = seconds(Date.now()) - 3600;
    await subscription(p, id, 'active', { created }).expect(200);
    expect(await tier(p)).toBe('FREE');
  });

  it('is not switched off by the end of a replaced subscription', async () => {
    const p = await t.player();
    const [old, current] = [`sub_${randomUUID()}`, `sub_${randomUUID()}`];
    await subscription(p, old, 'active').expect(200);
    await subscription(p, current, 'active').expect(200);
    await subscription(p, old, 'canceled').expect(200);
    expect(await tier(p)).toBe('PREMIUM');
  });

  it('lets Stripe redeliver an event whose processing failed', async () => {
    const p = await t.player();
    const id = `sub_${randomUUID()}`;
    const eventId = `evt_${randomUUID()}`;
    const svc = t.app.get(SubscriptionService) as unknown as {
      dispatch: () => Promise<void>;
    };
    const spy = jest
      .spyOn(svc, 'dispatch')
      .mockRejectedValueOnce(new Error('database hiccup'));
    await subscription(p, id, 'active', { id: eventId }).expect(500);
    spy.mockRestore();
    await subscription(p, id, 'active', { id: eventId }).expect(200);
    expect(await tier(p)).toBe('PREMIUM');
  });

  it('ignores events about unknown accounts', async () => {
    const ghost = { userId: 'ghost' } as Player;
    await subscription(ghost, `sub_${randomUUID()}`, 'active').expect(200);
  });

  describe('store receipts', () => {
    const redeem = (p: Player, externalId: string, days = 30) => {
      jest.spyOn(t.app.get(AppleReceiptVerifier), 'verify').mockResolvedValue({
        externalId,
        isActive: days > 0,
        expiresAt: new Date(Date.now() + days * 86400000),
      } as never);
      return p.call('post', '/subscription/iap', {
        provider: 'APPLE_IAP',
        receipt: `receipt-${externalId}`,
      });
    };

    it('serve one account each', async () => {
      const [a, b] = [await t.player(), await t.player()];
      const id = randomUUID();
      await redeem(a, id).expect(201);
      await redeem(a, id).expect(201);
      await redeem(b, id).expect(409);
      expect([await tier(a), await tier(b)]).toEqual(['PREMIUM', 'FREE']);
    });

    it('stop granting Premium when they expire', async () => {
      const p = await t.player();
      await redeem(p, randomUUID(), -1).expect(201);
      expect(await tier(p)).toBe('FREE');
    });

    it('do not switch off a subscription bought elsewhere', async () => {
      const p = await t.player();
      await subscription(p, `sub_${randomUUID()}`, 'active').expect(200);
      await redeem(p, randomUUID(), -1).expect(201);
      expect(await tier(p)).toBe('PREMIUM');
    });

    it('are checked again, so refunds end Premium', async () => {
      const p = await t.player();
      const id = randomUUID();
      await redeem(p, id).expect(201);
      const where = { userId: p.userId };
      await t.prisma.subscription.updateMany({
        where: { provider: 'APPLE_IAP', userId: { not: p.userId } },
        data: { lastVerifiedAt: new Date() },
      });
      await t.prisma.subscription.update({
        where,
        data: { lastVerifiedAt: new Date(0) },
      });
      jest.spyOn(t.app.get(AppleReceiptVerifier), 'verify').mockResolvedValue({
        externalId: id,
        isActive: false,
        expiresAt: new Date(),
      } as never);
      await t.app.get(SubscriptionService).reverifyReceipts();
      expect(await tier(p)).toBe('FREE');
    });
  });
});
