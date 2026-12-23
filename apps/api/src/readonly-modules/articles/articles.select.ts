import type { Prisma } from '@app/prisma';

export const publicArticleAuthorSelect = {
  firstName: true,
  lastName: true,
  avatarUrl: true,
} satisfies Prisma.AdminSelect;

export const publicArticleListSelect = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  coverImageUrl: true,
  readingTimeMinutes: true,
  isFeatured: true,
  sourceName: true,
  publishedAt: true,
  author: { select: publicArticleAuthorSelect },
  tags: {
    select: { tag: { select: { id: true, name: true, slug: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.ArticleSelect;

export const publicArticleDetailSelect = {
  ...publicArticleListSelect,
  content: true,
  sourceUrl: true,
  updatedAt: true,
} satisfies Prisma.ArticleSelect;
