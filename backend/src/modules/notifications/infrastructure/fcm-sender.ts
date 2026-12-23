import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JWT } from 'google-auth-library';

export interface FcmMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;

/**
 * Sends pushes through the FCM HTTP v1 API with a service account. Optional:
 * without the three FIREBASE_* variables `enabled` is false and nothing is sent.
 */
@Injectable()
export class FcmSender {
  private readonly logger = new Logger(FcmSender.name);
  private client?: JWT;

  constructor(private readonly config: ConfigService) {}

  /** True when Firebase credentials are present in the environment. */
  get enabled(): boolean {
    return ['projectId', 'clientEmail', 'privateKey'].every((key) =>
      this.config.get<string>(`firebase.${key}`),
    );
  }

  /**
   * Push a notification to several devices. Returns the tokens FCM reported as
   * permanently invalid, so the caller can prune them.
   */
  async sendMulticast(
    tokens: string[],
    message: FcmMessage,
  ): Promise<string[]> {
    if (tokens.length === 0 || !this.enabled) return [];
    const { token: accessToken } = await this.auth().getAccessToken();
    const results = await Promise.allSettled(
      tokens.map((token) => this.sendOne(token, message, accessToken)),
    );
    return tokens.filter((_, i) => {
      const result = results[i];
      if (result.status === 'fulfilled') return result.value === 'dead';
      this.logger.warn(`Push not delivered: ${String(result.reason)}`);
      return false;
    });
  }

  private async sendOne(
    token: string,
    message: FcmMessage,
    accessToken: string | null | undefined,
  ): Promise<'sent' | 'dead'> {
    const project = this.config.get<string>('firebase.projectId');
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${project}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data: message.data,
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (res.ok) return 'sent';
    const body = await res.text();
    // The app was uninstalled or the token replaced.
    if (res.status === 404 || body.includes('UNREGISTERED')) return 'dead';
    throw new Error(`FCM answered ${res.status}`);
  }

  private auth(): JWT {
    this.client ??= new JWT({
      email: this.config.get<string>('firebase.clientEmail'),
      // Env vars store the PEM with literal "\n"; restore real newlines.
      key: this.config
        .get<string>('firebase.privateKey')
        ?.replace(/\\n/g, '\n'),
      scopes: [FCM_SCOPE],
    });
    return this.client;
  }
}
