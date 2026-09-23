import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';

class MailerEnv {
  @IsString()
  @IsNotEmpty()
  MAIL_HOST: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  MAIL_PORT: number = 587;

  @IsOptional()
  @IsString()
  MAIL_USER?: string;

  @IsOptional()
  @IsString()
  MAIL_PASSWORD?: string;

  @IsString()
  @IsNotEmpty()
  MAIL_FROM: string;

  @IsOptional()
  @IsString()
  MAIL_APP_NAME: string = 'Dev Mentor';

  @IsOptional()
  @IsUrl({ require_tld: false })
  MAIL_APP_URL?: string;
}

export const mailerConfig = registerAs('mailer', () => {
  const env = validateEnv(MailerEnv);

  return {
    host: env.MAIL_HOST,
    port: env.MAIL_PORT,
    // Port 465 uses implicit TLS; every other port upgrades via STARTTLS.
    secure: env.MAIL_PORT === 465,
    auth:
      env.MAIL_USER && env.MAIL_PASSWORD
        ? { user: env.MAIL_USER, pass: env.MAIL_PASSWORD }
        : undefined,
    from: env.MAIL_FROM,
    appName: env.MAIL_APP_NAME,
    appUrl: env.MAIL_APP_URL || undefined,
  };
});
