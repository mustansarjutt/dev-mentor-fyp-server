import { SnippetStatus } from '@app/prisma';

export const DELETABLE_SNIPPET_STATUSES: SnippetStatus[] = [
  SnippetStatus.DRAFT,
  SnippetStatus.PENDING_AI,
  SnippetStatus.AWAITING_MENTOR,
  SnippetStatus.REJECTED,
];

export const MAX_ACTIVE_MENTOR_CLAIMS = 3;

export const MAX_REVIEW_SUMMARY_LENGTH = 2000;
export const MAX_REVIEW_SECTION_LENGTH = 2000;
export const MAX_REVIEW_REFACTORED_CODE_LENGTH = 4000;
export const MAX_REVIEW_INLINE_COMMENTS = 50;
export const MAX_INLINE_COMMENT_BODY_LENGTH = 1000;
export const MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH = 2000;

export const MENTOR_CLAIMED_SNIPPET_STATUSES = [
  SnippetStatus.UNDER_REVIEW,
  SnippetStatus.COMPLETED,
] as const;

export type MentorClaimedSnippetStatus =
  (typeof MENTOR_CLAIMED_SNIPPET_STATUSES)[number];
