import type { Config } from './config.js';
import type { Logger } from './logger.js';

export interface MailProvider { send(to: string, subject: string, text: string): Promise<void> }
export class ConsoleMail implements MailProvider {
  sent: { to: string; subject: string; text: string }[] = [];
  constructor(private log: Logger) {}
  async send(to: string, subject: string, text: string) { this.sent.push({ to, subject, text }); this.log.info({ to, subject }, 'e-mail (mode console, non envoyé)'); }
}
export class ResendMail implements MailProvider {
  constructor(private key: string, private from: string) {}
  async send(to: string, subject: string, text: string) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: this.from, to, subject, text }) });
    if (!r.ok) throw new Error(`Envoi e-mail refusé (${r.status})`);
  }
}
export const createMail = (c: Config, log: Logger): MailProvider => (c.MAIL_PROVIDER === 'resend' && c.RESEND_API_KEY ? new ResendMail(c.RESEND_API_KEY, c.MAIL_FROM) : new ConsoleMail(log));
