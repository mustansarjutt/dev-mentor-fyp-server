import { RedisService } from '@app/redis';
import { InjectQueue } from '@nestjs/bullmq';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Queue } from 'bullmq';
import { aiReviewConfig } from './ai-review.config';
import {
  AI_REVIEW_BACKOFF_DELAY_MS,
  AI_REVIEW_JOB,
  AI_REVIEW_QUEUE,
  AI_REVIEW_QUOTA_KEY_PREFIX,
  AI_REVIEW_QUOTA_TTL_SECONDS,
} from './ai-review.constants';
import type { AiReviewJobData } from './ai-review.types';

@Injectable()
export class AiReviewQueueService {
  private readonly logger = new Logger(AiReviewQueueService.name);

  constructor(
    @InjectQueue(AI_REVIEW_QUEUE) private readonly queue: Queue,
    private readonly redis: RedisService,
    @Inject(aiReviewConfig.KEY)
    private readonly config: ConfigType<typeof aiReviewConfig>,
  ) {}

  async enqueue(snippetId: string, revision: number): Promise<boolean> {
    const data: AiReviewJobData = { snippetId, revision };

    try {
      await this.queue.add(AI_REVIEW_JOB, data, {
        jobId: aiReviewJobId(snippetId, revision),
        attempts: this.config.maxAttempts,
        backoff: { type: 'exponential', delay: AI_REVIEW_BACKOFF_DELAY_MS },
        removeOnComplete: { age: 60 * 60, count: 1000 },
        removeOnFail: { age: 24 * 60 * 60 },
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to enqueue AI review for snippet ${snippetId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async assertWithinDailyQuota(userId: string): Promise<void> {
    const limit = this.config.dailyLimitPerUser;
    if (limit === 0) {
      return;
    }

    const day = new Date().toISOString().slice(0, 10);
    const key = `${AI_REVIEW_QUOTA_KEY_PREFIX}:${userId}:${day}`;

    let used: number;
    try {
      used = await this.redis.incr(key);
      if (used === 1) {
        await this.redis.expire(key, AI_REVIEW_QUOTA_TTL_SECONDS);
      }
    } catch (error) {
      this.logger.warn(
        `Skipping AI review quota check: ${(error as Error).message}`,
      );
      return;
    }

    if (used > limit) {
      throw new HttpException(
        `You can request up to ${limit} AI reviews per day. Try again tomorrow.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}

export function aiReviewJobId(snippetId: string, revision: number) {
  return `review-${snippetId}-${revision}`;
}
