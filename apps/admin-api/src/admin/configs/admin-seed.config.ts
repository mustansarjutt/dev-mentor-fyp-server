import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsPassword } from '../dto/is-password.decorator';
import { NormalizeEmail } from '../dto/normalize-email.transform';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

class AdminSeedEnv {
  @IsString()
  @MinLength(32, { message: 'ADMIN_SEED_KEY must be at least 32 characters' })
  ADMIN_SEED_KEY: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  ADMIN_SEED_FIRST_NAME: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  ADMIN_SEED_LAST_NAME: string;

  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  ADMIN_SEED_EMAIL: string;

  @IsPassword()
  ADMIN_SEED_PASSWORD: string;
}

export const adminSeedConfig = registerAs('adminSeed', () => {
  if (!process.env.ADMIN_SEED_KEY) return { credentials: null };

  const env = validateEnv(AdminSeedEnv);
  return {
    credentials: {
      key: env.ADMIN_SEED_KEY,
      firstName: env.ADMIN_SEED_FIRST_NAME,
      lastName: env.ADMIN_SEED_LAST_NAME,
      email: env.ADMIN_SEED_EMAIL,
      password: env.ADMIN_SEED_PASSWORD,
    },
  };
});
