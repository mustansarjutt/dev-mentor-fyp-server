import { AiReviewStatus } from '@app/prisma';

export const AI_REVIEW_QUEUE = 'ai-review';
export const AI_REVIEW_JOB = 'review';
export const AI_REVIEW_SWEEP_JOB = 'sweep';
export const AI_REVIEW_SWEEP_SCHEDULER_ID = 'ai-review-sweeper';

export const AI_REVIEW_PROMPT_VERSION = 1;
export const AI_REVIEW_MAX_OUTPUT_TOKENS = 8192;

export const AI_REVIEW_BACKOFF_DELAY_MS = 10_000;
export const AI_REVIEW_MAX_RATE_LIMIT_WAIT_MS = 2 * 60 * 1000;
export const AI_REVIEW_MAX_RATE_LIMIT_WAITS = 5;
export const AI_REVIEW_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
export const AI_REVIEW_STALE_AFTER_MS = 10 * 60 * 1000;
export const AI_REVIEW_SWEEP_BATCH_SIZE = 100;

export const AI_REVIEW_EVENTS_CHANNEL = 'ai-review:events';
export const AI_REVIEW_SSE_HEARTBEAT_MS = 15_000;
export const AI_REVIEW_SSE_MAX_DURATION_MS = 3 * 60 * 1000;

export const AI_REVIEW_QUOTA_KEY_PREFIX = 'ai-review:quota';
export const AI_REVIEW_QUOTA_TTL_SECONDS = 24 * 60 * 60;

export const MAX_AI_INLINE_COMMENTS = 20;
export const MAX_AI_TAGS = 3;
export const MAX_AI_LIST_ITEMS = 8;
export const MAX_AI_LIST_ITEM_LENGTH = 300;
export const MAX_AI_REJECTION_REASON_LENGTH = 500;
export const MAX_AI_ERROR_LENGTH = 500;

export const ACTIVE_AI_REVIEW_STATUSES: AiReviewStatus[] = [
  AiReviewStatus.QUEUED,
  AiReviewStatus.PROCESSING,
];
