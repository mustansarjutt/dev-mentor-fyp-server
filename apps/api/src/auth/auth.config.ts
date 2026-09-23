import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import { IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

class AuthEnv {
  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters' })
  JWT_SECRET: string;

  @IsOptional()
  @IsInt()
  @Min(60)
  JWT_EXPIRES_IN: number = 86_400;
}

export const authConfig = registerAs('auth', () => {
  const env = validateEnv(AuthEnv);

  return {
    jwtSecret: env.JWT_SECRET,
    jwtExpiresInSeconds: env.JWT_EXPIRES_IN,
  };
});
