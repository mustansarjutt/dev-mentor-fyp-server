import { Provider } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { mailerConfig } from './mailer.config';
import { MAILER_TRANSPORT } from './mailer.constants';

export type MailTransport = Transporter<SMTPTransport.SentMessageInfo>;

export const MailerTransportProvider: Provider<MailTransport> = {
  provide: MAILER_TRANSPORT,
  inject: [mailerConfig.KEY],
  useFactory: (config: ConfigType<typeof mailerConfig>) =>
    createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      pool: true,
    }),
};
