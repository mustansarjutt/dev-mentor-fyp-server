import { validateEnv } from '@app/common';
import { registerAs } from '@nestjs/config';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

class AiReviewEnv {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  AI_REVIEW_CONCURRENCY: number = 2;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  AI_REVIEW_RATE_LIMIT_PER_MINUTE: number = 8;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  AI_REVIEW_MAX_ATTEMPTS: number = 3;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  AI_REVIEW_DAILY_LIMIT_PER_USER: number = 10;
}

export const aiReviewConfig = registerAs('aiReview', () => {
  const env = validateEnv(AiReviewEnv);

  return {
    concurrency: env.AI_REVIEW_CONCURRENCY,
    rateLimitPerMinute: env.AI_REVIEW_RATE_LIMIT_PER_MINUTE,
    maxAttempts: env.AI_REVIEW_MAX_ATTEMPTS,
    dailyLimitPerUser: env.AI_REVIEW_DAILY_LIMIT_PER_USER,
  };
});
