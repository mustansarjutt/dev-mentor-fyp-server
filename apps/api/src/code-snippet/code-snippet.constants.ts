import { SnippetStatus } from '@app/prisma';

export const DELETABLE_SNIPPET_STATUSES: SnippetStatus[] = [
  SnippetStatus.DRAFT,
  SnippetStatus.PENDING_AI,
  SnippetStatus.AWAITING_MENTOR,
  SnippetStatus.REJECTED,
];

export const MAX_ACTIVE_MENTOR_CLAIMS = 3;
