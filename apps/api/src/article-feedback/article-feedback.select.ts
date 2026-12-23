import type { Prisma } from '@app/prisma';

export const myFeedbackSelect = {
  helpful: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ArticleFeedbackSelect;
