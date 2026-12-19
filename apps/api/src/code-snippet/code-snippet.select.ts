import type { Prisma } from '@app/prisma';

export const snippetAuthorSelect = {
  id: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

export const snippetTagsInclude = {
  tags: {
    select: {
      source: true,
      tag: {
        select: { id: true, name: true, slug: true },
      },
    },
  },
} satisfies Prisma.CodeSnippetInclude;

export const snippetReviewSummarySelect = {
  id: true,
  verdict: true,
  createdAt: true,
} satisfies Prisma.SnippetReviewSelect;

export const snippetReviewInclude = {
  mentor: {
    select: snippetAuthorSelect,
  },
  inlineComments: {
    orderBy: [{ startLine: 'asc' }, { endLine: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.SnippetReviewInclude;

export const aiReviewSummarySelect = {
  status: true,
  verdict: true,
  score: true,
  rejectionReason: true,
} satisfies Prisma.AiReviewSelect;

export const aiReviewDetailSelect = {
  id: true,
  status: true,
  rejectionReason: true,
  verdict: true,
  score: true,
  summary: true,
  strengths: true,
  improvements: true,
  refactoredCode: true,
  model: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  inlineComments: {
    select: {
      id: true,
      startLine: true,
      endLine: true,
      severity: true,
      body: true,
      suggestedCode: true,
    },
    orderBy: [{ startLine: 'asc' }, { endLine: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.AiReviewSelect;

export const userSnippetListInclude = {
  ...snippetTagsInclude,
  review: {
    select: snippetReviewSummarySelect,
  },
  aiReview: {
    select: aiReviewSummarySelect,
  },
} satisfies Prisma.CodeSnippetInclude;

export const mentorSnippetInclude = {
  ...snippetTagsInclude,
  author: {
    select: snippetAuthorSelect,
  },
  aiReview: {
    select: aiReviewSummarySelect,
  },
} satisfies Prisma.CodeSnippetInclude;

export const claimedSnippetInclude = mentorSnippetInclude;

export const claimedSnippetListInclude = {
  ...mentorSnippetInclude,
  review: {
    select: snippetReviewSummarySelect,
  },
} satisfies Prisma.CodeSnippetInclude;

export const snippetDetailInclude = {
  ...mentorSnippetInclude,
  assignedMentor: {
    select: snippetAuthorSelect,
  },
  review: {
    include: snippetReviewInclude,
  },
  aiReview: {
    select: aiReviewDetailSelect,
  },
} satisfies Prisma.CodeSnippetInclude;
