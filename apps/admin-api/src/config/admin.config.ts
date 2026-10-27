import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

class AdminEnv {
  @IsOptional()
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: string = 'development';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  ADMIN_PORT: number = 3001;

  @IsOptional()
  @IsString()
  @Matches(/^[^*]*$/, {
    message: 'ADMIN_CORS_ORIGINS cannot contain * because auth uses cookies',
  })
  ADMIN_CORS_ORIGINS: string = 'http://localhost:5173';
}

export const adminConfig = registerAs('admin', () => {
  const env = validateEnv(AdminEnv);

  return {
    isProduction: env.NODE_ENV === 'production',
    port: env.ADMIN_PORT,
    corsOrigins: env.ADMIN_CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
});
