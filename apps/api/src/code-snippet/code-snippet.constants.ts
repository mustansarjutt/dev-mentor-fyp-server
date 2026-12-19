import { SnippetStatus } from '@app/prisma';

export const AUTHOR_MUTABLE_SNIPPET_STATUSES: SnippetStatus[] = [
  SnippetStatus.DRAFT,
  SnippetStatus.PENDING_AI,
  SnippetStatus.AWAITING_MENTOR,
  SnippetStatus.REJECTED,
];

export const SUBMITTABLE_SNIPPET_STATUSES: SnippetStatus[] = [
  SnippetStatus.DRAFT,
  SnippetStatus.REJECTED,
];

export const AI_REREVIEW_SNIPPET_STATUSES: SnippetStatus[] = [
  SnippetStatus.PENDING_AI,
  SnippetStatus.AWAITING_MENTOR,
];

export const MENTOR_CLAIMABLE_STATUS = SnippetStatus.AWAITING_MENTOR;

export const MENTOR_CLAIMED_SNIPPET_STATUSES = [
  SnippetStatus.UNDER_REVIEW,
  SnippetStatus.COMPLETED,
] as const;

export type MentorClaimedSnippetStatus =
  (typeof MENTOR_CLAIMED_SNIPPET_STATUSES)[number];

export const MAX_ACTIVE_MENTOR_CLAIMS = 3;
export const CLAIM_EXPIRY_HOURS = 48;

export const MAX_SNIPPET_TITLE_LENGTH = 150;
export const MAX_SNIPPET_CODE_LENGTH = 2000;
export const MAX_SNIPPET_DESCRIPTION_LENGTH = 500;
export const MAX_SNIPPET_TAGS = 5;

export const MAX_REVIEW_SUMMARY_LENGTH = 2000;
export const MAX_REVIEW_SECTION_LENGTH = 2000;
export const MAX_REVIEW_REFACTORED_CODE_LENGTH = 4000;
export const MAX_REVIEW_INLINE_COMMENTS = 50;
export const MAX_INLINE_COMMENT_BODY_LENGTH = 1000;
export const MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH = 2000;
