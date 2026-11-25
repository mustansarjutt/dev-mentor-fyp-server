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

export const claimedSnippetInclude = {
  ...snippetTagsInclude,
  author: {
    select: snippetAuthorSelect,
  },
} satisfies Prisma.CodeSnippetInclude;
