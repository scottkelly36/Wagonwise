import nodemailer from 'nodemailer';
import type { SalesMailer, SalesMessage } from '../application/ports.js';

export interface ZohoSalesMailerConfig {
  readonly user: string;
  /** An application-specific password from the Zoho account's Security page. */
  readonly password: string;
  /** smtp.zoho.eu for the EU data centre (where UK accounts are), smtp.zoho.com for the US one. */
  readonly host: string;
  readonly fromName: string;
}

/**
 * Sends WagonWise's sales emails through the owner's Zoho Mail mailbox over SMTP (port 465, TLS from the first byte), so the
 * message leaves from the address replies go to. A copy goes to the same mailbox by Bcc, so there is always a record of exactly
 * what was sent, whether or not Zoho files it in Sent. Used by nothing else: sign-in and system emails go through Resend.
 */
export class ZohoSalesMailer implements SalesMailer {
  readonly from: string;
  private readonly transport;

  constructor(private readonly config: ZohoSalesMailerConfig) {
    this.from = config.user;
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: 465,
      secure: true,
      auth: { user: config.user, pass: config.password },
      // A slow or stuck mail server must not hold the person's request open for minutes.
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }

  async send(message: SalesMessage): Promise<void> {
    await this.transport.sendMail({
      from: { name: this.config.fromName, address: this.config.user },
      to: message.to,
      bcc: this.config.user,
      subject: message.subject,
      text: message.text,
      ...(message.html === undefined ? {} : { html: message.html }),
    });
  }
}
