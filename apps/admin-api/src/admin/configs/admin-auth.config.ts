import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import { IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

class AdminAuthEnv {
  @IsString()
  @MinLength(32, { message: 'ADMIN_JWT_SECRET must be at least 32 characters' })
  ADMIN_JWT_SECRET: string;

  @IsOptional()
  @IsInt()
  @Min(60)
  ADMIN_JWT_SECRET_EXPIRES_IN: number = 900;
}

export const adminAuthConfig = registerAs('adminAuth', () => {
  const env = validateEnv(AdminAuthEnv);

  return {
    jwtSecret: env.ADMIN_JWT_SECRET,
    jwtExpiresInSeconds: env.ADMIN_JWT_SECRET_EXPIRES_IN,
  };
});
