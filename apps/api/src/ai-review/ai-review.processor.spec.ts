import { AiProviderError } from '@app/ai';
import type { ConfigType } from '@nestjs/config';
import {
  type Job,
  type Queue,
  RateLimitError,
  UnrecoverableError,
} from 'bullmq';
import type { aiReviewConfig } from './ai-review.config';
import { AiReviewProcessor } from './ai-review.processor';
import type { AiReviewService } from './ai-review.service';
import type { AiReviewSweeper } from './ai-review.sweeper';
import type { AiReviewJobData } from './ai-review.types';

const SNIPPET_ID = 'snippet-1';

describe('AiReviewProcessor', () => {
  const aiReviewService = { review: jest.fn(), markFailed: jest.fn() };
  const sweeper = { sweep: jest.fn() };
  const worker = { rateLimit: jest.fn(), concurrency: 1 };
  const config: ConfigType<typeof aiReviewConfig> = {
    concurrency: 2,
    rateLimitPerMinute: 8,
    maxAttempts: 3,
    dailyLimitPerUser: 10,
  };

  const processor = new AiReviewProcessor(
    aiReviewService as unknown as AiReviewService,
    sweeper as unknown as AiReviewSweeper,
    {} as Queue,
    config,
  );
  Object.assign(processor, { _worker: worker });

  const buildJob = (overrides: Partial<Job<AiReviewJobData>> = {}) =>
    ({
      name: 'review',
      data: { snippetId: SNIPPET_ID, revision: 1 },
      opts: { attempts: 3 },
      attemptsMade: 0,
      attemptsStarted: 1,
      ...overrides,
    }) as Job<AiReviewJobData>;

  beforeEach(() => jest.clearAllMocks());

  it('runs the sweeper for sweep jobs', async () => {
    sweeper.sweep.mockResolvedValueOnce(2);

    await expect(processor.process(buildJob({ name: 'sweep' }))).resolves.toBe(
      2,
    );
    expect(aiReviewService.review).not.toHaveBeenCalled();
  });

  it('returns the review outcome', async () => {
    aiReviewService.review.mockResolvedValueOnce('completed');

    await expect(processor.process(buildJob())).resolves.toBe('completed');
    expect(aiReviewService.review).toHaveBeenCalledWith(SNIPPET_ID, 1);
  });

  it('rethrows a retryable error before the last attempt', async () => {
    const error = new AiProviderError('server', 'Gemini is down');
    aiReviewService.review.mockRejectedValueOnce(error);

    await expect(processor.process(buildJob())).rejects.toBe(error);
    expect(aiReviewService.markFailed).not.toHaveBeenCalled();
  });

  it('marks the review failed on the last attempt', async () => {
    aiReviewService.review.mockRejectedValueOnce(
      new AiProviderError('server', 'Gemini is down'),
    );

    await expect(
      processor.process(buildJob({ attemptsMade: 2 })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(aiReviewService.markFailed).toHaveBeenCalledWith(
      SNIPPET_ID,
      1,
      'Gemini is down',
    );
  });

  it('marks the review failed immediately for non-retryable errors', async () => {
    aiReviewService.review.mockRejectedValueOnce(
      new AiProviderError('refusal', 'Response blocked: SAFETY'),
    );

    await expect(processor.process(buildJob())).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(aiReviewService.markFailed).toHaveBeenCalledTimes(1);
  });

  it('hides internal error details from the stored failure reason', async () => {
    aiReviewService.review.mockRejectedValueOnce(
      new Error('connection refused'),
    );

    await expect(
      processor.process(buildJob({ attemptsMade: 2 })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(aiReviewService.markFailed).toHaveBeenCalledWith(
      SNIPPET_ID,
      1,
      'Internal error while running the AI review',
    );
  });

  it('pauses the queue for a short provider rate limit', async () => {
    aiReviewService.review.mockRejectedValueOnce(
      new AiProviderError('rate_limit', 'Too many requests', {
        retryAfterMs: 30_000,
      }),
    );

    await expect(processor.process(buildJob())).rejects.toBeInstanceOf(
      RateLimitError,
    );
    expect(worker.rateLimit).toHaveBeenCalledWith(30_000);
    expect(aiReviewService.markFailed).not.toHaveBeenCalled();
  });

  it('treats a long rate limit as a normal failed attempt', async () => {
    const error = new AiProviderError('rate_limit', 'Daily quota reached', {
      retryAfterMs: 60 * 60 * 1000,
    });
    aiReviewService.review.mockRejectedValueOnce(error);

    await expect(processor.process(buildJob())).rejects.toBe(error);
    expect(worker.rateLimit).not.toHaveBeenCalled();
  });

  it('stops waiting on rate limits after repeated pauses', async () => {
    const error = new AiProviderError('rate_limit', 'Too many requests', {
      retryAfterMs: 30_000,
    });
    aiReviewService.review.mockRejectedValueOnce(error);

    await expect(
      processor.process(buildJob({ attemptsStarted: 6 })),
    ).rejects.toBe(error);
    expect(worker.rateLimit).not.toHaveBeenCalled();
  });
});
