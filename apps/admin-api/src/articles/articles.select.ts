import type { Prisma } from '@app/prisma';

export const articleAuthorSelect = {
  id: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
} satisfies Prisma.AdminSelect;

export const articleListSelect = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  status: true,
  isFeatured: true,
  readingTimeMinutes: true,
  coverImageUrl: true,
  sourceName: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: articleAuthorSelect },
  tags: {
    select: { tag: { select: { id: true, name: true, slug: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.ArticleSelect;

export const articleDetailSelect = {
  ...articleListSelect,
  content: true,
  sourceUrl: true,
} satisfies Prisma.ArticleSelect;

export const feedbackUserSelect = {
  id: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  role: true,
} satisfies Prisma.UserSelect;

export const adminFeedbackSelect = {
  id: true,
  helpful: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
  user: { select: feedbackUserSelect },
} satisfies Prisma.ArticleFeedbackSelect;
