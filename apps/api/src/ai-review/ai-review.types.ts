import type { AiReviewStatus, SnippetStatus } from '@app/prisma';

export interface AiReviewJobData {
  snippetId: string;
  revision: number;
}

export interface AiReviewEvent {
  snippetId: string;
  revision: number;
  aiStatus: AiReviewStatus | null;
  snippetStatus: SnippetStatus;
}

export type AiReviewOutcome = 'completed' | 'stale';
