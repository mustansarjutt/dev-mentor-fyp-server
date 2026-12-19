import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export enum AiProviderName {
  Gemini = 'gemini',
}

class AiEnv {
  @IsOptional()
  @IsEnum(AiProviderName)
  AI_PROVIDER: AiProviderName = AiProviderName.Gemini;

  @IsString()
  @IsNotEmpty()
  AI_MODEL: string;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(600000)
  AI_REQUEST_TIMEOUT_MS: number = 60000;

  @ValidateIf((env: AiEnv) => env.AI_PROVIDER === AiProviderName.Gemini)
  @IsString()
  @IsNotEmpty()
  GEMINI_API_KEY?: string;
}

export const aiConfig = registerAs('ai', () => {
  const env = validateEnv(AiEnv);

  return {
    provider: env.AI_PROVIDER,
    model: env.AI_MODEL,
    timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
    geminiApiKey: env.GEMINI_API_KEY ?? '',
  };
});
