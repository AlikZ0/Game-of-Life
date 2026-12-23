import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Outgoing mail over SMTP. Optional: off until SMTP_URL is set. */
@Injectable()
export class MailerService {
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const url = config.get<string>('mail.smtpUrl');
    this.from = config.get<string>(
      'mail.from',
      'Life Quest <no-reply@localhost>',
    );
    this.transport = url ? createTransport(url) : null;
  }

  get enabled(): boolean {
    return this.transport !== null;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transport) {
      throw new ServiceUnavailableException('Email is not configured');
    }
    await this.transport.sendMail({ from: this.from, ...message });
  }
}
