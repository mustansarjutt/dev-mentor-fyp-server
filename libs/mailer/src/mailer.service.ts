import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { SendMailOptions } from 'nodemailer';
import { mailerConfig } from './mailer.config';
import { MAILER_TRANSPORT } from './mailer.constants';
import type { MailTransport } from './mailer.provider';
import {
  forgotPasswordTemplate,
  otpTemplate,
  passwordResetOtpTemplate,
  welcomeTemplate,
  type ForgotPasswordEmailData,
  type OtpEmailData,
  type RenderedEmail,
  type TemplateContext,
  type WelcomeEmailData,
} from './templates';

@Injectable()
export class MailerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailerService.name);
  private readonly context: TemplateContext;

  constructor(
    @Inject(MAILER_TRANSPORT) private readonly transport: MailTransport,
    @Inject(mailerConfig.KEY)
    private readonly config: ConfigType<typeof mailerConfig>,
  ) {
    this.context = { appName: config.appName, appUrl: config.appUrl };
  }

  async onModuleInit() {
    try {
      await this.transport.verify();
      this.logger.log('SMTP connection verified');
    } catch (error) {
      this.logger.warn(`SMTP verification failed: ${(error as Error).message}`);
    }
  }

  onModuleDestroy() {
    this.transport.close();
  }

  sendOtpEmail(to: string, data: OtpEmailData): Promise<void> {
    return this.sendTemplate(to, otpTemplate(this.context, data));
  }

  sendPasswordResetOtpEmail(to: string, data: OtpEmailData): Promise<void> {
    return this.sendTemplate(to, passwordResetOtpTemplate(this.context, data));
  }

  sendForgotPasswordEmail(
    to: string,
    data: ForgotPasswordEmailData,
  ): Promise<void> {
    return this.sendTemplate(to, forgotPasswordTemplate(this.context, data));
  }

  sendWelcomeEmail(to: string, data: WelcomeEmailData): Promise<void> {
    return this.sendTemplate(to, welcomeTemplate(this.context, data));
  }

  async sendMail(options: SendMailOptions): Promise<void> {
    try {
      await this.transport.sendMail({ from: this.config.from, ...options });
    } catch (error) {
      this.logger.error(
        `Failed to send "${options.subject}": ${(error as Error).message}`,
      );
      throw new Error(`Email delivery failed: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }

  private sendTemplate(
    to: string,
    { subject, html, text }: RenderedEmail,
  ): Promise<void> {
    return this.sendMail({ to, subject, html, text });
  }
}
