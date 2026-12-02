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

export const mentorSnippetInclude = {
  ...snippetTagsInclude,
  author: {
    select: snippetAuthorSelect,
  },
} satisfies Prisma.CodeSnippetInclude;

export const claimedSnippetInclude = mentorSnippetInclude;

export const snippetDetailInclude = {
  ...mentorSnippetInclude,
  assignedMentor: {
    select: snippetAuthorSelect,
  },
} satisfies Prisma.CodeSnippetInclude;

export const snippetReviewInclude = {
  mentor: {
    select: snippetAuthorSelect,
  },
  inlineComments: {
    orderBy: [{ startLine: 'asc' }, { endLine: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.SnippetReviewInclude;
