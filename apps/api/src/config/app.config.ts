import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class AppEnv {
  @IsOptional()
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  PORT: number = 3000;

  @IsOptional()
  @IsString()
  @Matches(/^[^*]*$/, {
    message:
      'CORS_ORIGINS cannot contain * because auth uses cookies; list the frontend origins',
  })
  CORS_ORIGINS: string = 'http://localhost:3000';

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  FRONTEND_URL: string = 'http://localhost:3000';
}

export const appConfig = registerAs('app', () => {
  const env = validateEnv(AppEnv);
  const origins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === Environment.Production,
    port: env.PORT,
    corsOrigins: origins,
    frontendUrl: env.FRONTEND_URL.replace(/\/+$/, ''),
  };
});
