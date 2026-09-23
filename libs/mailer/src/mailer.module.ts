import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { mailerConfig } from './mailer.config';
import { MailerTransportProvider } from './mailer.provider';
import { MailerService } from './mailer.service';

@Module({
  imports: [ConfigModule.forFeature(mailerConfig)],
  providers: [MailerTransportProvider, MailerService],
  exports: [MailerService],
})
export class MailerModule {}
