import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(msg: MailMessage): Promise<void>;
}

/**
 * Sem provedor configurado (dev/testes), o e-mail vai para o log da API: o link de confirmação aparece lá.
 * Em produção use MAIL_PROVIDER=resend: o log não é lugar para guardar links de acesso à conta.
 */
export function createMailer(config: Config, log: FastifyBaseLogger): Mailer {
  if (config.MAIL_PROVIDER === 'resend') {
    return {
      async send(msg) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: config.MAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`resend respondeu ${res.status}`);
      },
    };
  }
  return {
    async send(msg) {
      // Em produção o corpo (que traz o link de acesso) não vai para o log.
      const body = config.NODE_ENV === 'production' ? {} : { text: msg.text };
      log.info({ to: msg.to, subject: msg.subject, ...body }, 'e-mail (provedor "log": não foi enviado)');
    },
  };
}
