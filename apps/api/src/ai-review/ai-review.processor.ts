import { AiProviderError } from '@app/ai';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { aiReviewConfig } from './ai-review.config';
import {
  AI_REVIEW_MAX_RATE_LIMIT_WAIT_MS,
  AI_REVIEW_MAX_RATE_LIMIT_WAITS,
  AI_REVIEW_QUEUE,
  AI_REVIEW_SWEEP_JOB,
} from './ai-review.constants';
import { AiReviewService } from './ai-review.service';
import { AiReviewSweeper } from './ai-review.sweeper';
import type { AiReviewJobData } from './ai-review.types';

@Processor(AI_REVIEW_QUEUE)
export class AiReviewProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(AiReviewProcessor.name);

  constructor(
    private readonly aiReviewService: AiReviewService,
    private readonly sweeper: AiReviewSweeper,
    @InjectQueue(AI_REVIEW_QUEUE) private readonly queue: Queue,
    @Inject(aiReviewConfig.KEY)
    private readonly config: ConfigType<typeof aiReviewConfig>,
  ) {
    super();
  }

  async onApplicationBootstrap() {
    this.worker.concurrency = this.config.concurrency;

    try {
      await this.queue.setGlobalRateLimit(
        this.config.rateLimitPerMinute,
        60_000,
      );
    } catch (error) {
      this.logger.error(
        `Failed to set the AI review rate limit: ${(error as Error).message}`,
      );
    }
  }

  async process(job: Job<AiReviewJobData>) {
    if (job.name === AI_REVIEW_SWEEP_JOB) {
      return this.sweeper.sweep();
    }

    const { snippetId, revision } = job.data;

    try {
      return await this.aiReviewService.review(snippetId, revision);
    } catch (error) {
      const providerError = error instanceof AiProviderError ? error : null;
      const rateLimitWaitMs = this.rateLimitWaitMs(job, providerError);

      if (rateLimitWaitMs !== null) {
        await this.worker.rateLimit(rateLimitWaitMs);
        throw Worker.RateLimitError();
      }

      const retryable = providerError?.retryable ?? true;
      const attempts = job.opts.attempts ?? 1;
      const finalAttempt = !retryable || job.attemptsMade + 1 >= attempts;
      const reason = (error as Error).message;

      if (!finalAttempt) {
        this.logger.warn(
          `AI review attempt ${job.attemptsMade + 1}/${attempts} failed for snippet ${snippetId}: ${reason}`,
        );
        throw error;
      }

      this.logger.error(`AI review failed for snippet ${snippetId}: ${reason}`);
      await this.aiReviewService.markFailed(
        snippetId,
        revision,
        providerError ? reason : 'Internal error while running the AI review',
      );
      throw new UnrecoverableError(reason);
    }
  }

  private rateLimitWaitMs(
    job: Job<AiReviewJobData>,
    error: AiProviderError | null,
  ): number | null {
    const waitMs =
      error?.kind === 'rate_limit' ? error.retryAfterMs : undefined;

    if (
      waitMs === undefined ||
      waitMs > AI_REVIEW_MAX_RATE_LIMIT_WAIT_MS ||
      job.attemptsStarted > AI_REVIEW_MAX_RATE_LIMIT_WAITS
    ) {
      return null;
    }

    return waitMs;
  }
}
