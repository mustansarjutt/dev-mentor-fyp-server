import { ArticleStatus, type PrismaService } from '@app/prisma';
import { NotFoundException } from '@nestjs/common';
import {
  publicArticleDetailSelect,
  publicArticleListSelect,
} from './articles.select';
import { ArticlesService } from './articles.service';
import { GetArticlesQueryDto } from './dto/get-articles-query.dto';

const ARTICLE_ID = 'article-1';

const article = {
  id: ARTICLE_ID,
  slug: 'gpt-5-is-here',
  title: 'GPT-5 Is Here',
  excerpt: 'What developers need to know',
  coverImageUrl: null,
  readingTimeMinutes: 3,
  isFeatured: true,
  sourceName: 'OpenAI',
  publishedAt: new Date('2026-12-10T08:00:00Z'),
  author: { firstName: 'Ada', lastName: 'Admin', avatarUrl: null },
  tags: [{ tag: { id: 'tag-1', name: 'ai', slug: 'ai' } }],
};

const query = (overrides: Partial<GetArticlesQueryDto> = {}) =>
  Object.assign(new GetArticlesQueryDto(), overrides);

describe('ArticlesService (readonly)', () => {
  const prisma = {
    article: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
    articleFeedback: { groupBy: jest.fn() },
  };
  const service = new ArticlesService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.article.findMany.mockResolvedValue([article]);
    prisma.article.count.mockResolvedValue(1);
    prisma.article.findUnique.mockResolvedValue({
      ...article,
      content: '# GPT-5\n\nBody',
      sourceUrl: 'https://openai.com/blog',
      updatedAt: new Date('2026-12-11T08:00:00Z'),
    });
    prisma.articleFeedback.groupBy.mockResolvedValue([]);
  });

  it('lists only published articles, newest first, with flattened tags', async () => {
    const result = await service.getArticles(query());

    expect(prisma.article.findMany).toHaveBeenCalledWith({
      where: { status: ArticleStatus.PUBLISHED },
      skip: 0,
      take: 10,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      select: publicArticleListSelect,
    });
    expect(result).toEqual({
      data: [{ ...article, tags: [{ id: 'tag-1', name: 'ai', slug: 'ai' }] }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
  });

  it('combines search, tag and featured filters for the page and the total', async () => {
    await service.getArticles(
      query({
        search: 'gpt',
        tagId: 'tag-1',
        featured: false,
        page: 3,
        limit: 5,
      }),
    );

    const where = {
      status: ArticleStatus.PUBLISHED,
      tags: { some: { tagId: 'tag-1' } },
      isFeatured: false,
      OR: [
        { title: { contains: 'gpt', mode: 'insensitive' } },
        { excerpt: { contains: 'gpt', mode: 'insensitive' } },
      ],
    };
    expect(prisma.article.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 10, take: 5 }),
    );
    expect(prisma.article.count).toHaveBeenCalledWith({ where });
  });

  it('returns a published article by slug with its feedback stats', async () => {
    prisma.articleFeedback.groupBy.mockResolvedValue([
      { helpful: true, _count: { _all: 7 } },
      { helpful: false, _count: { _all: 2 } },
    ]);

    const result = await service.getArticleBySlug('gpt-5-is-here');

    expect(prisma.article.findUnique).toHaveBeenCalledWith({
      where: { slug: 'gpt-5-is-here', status: ArticleStatus.PUBLISHED },
      select: publicArticleDetailSelect,
    });
    expect(prisma.articleFeedback.groupBy).toHaveBeenCalledWith({
      by: ['helpful'],
      where: { articleId: ARTICLE_ID },
      _count: { _all: true },
    });
    expect(result.data).toMatchObject({
      slug: 'gpt-5-is-here',
      content: '# GPT-5\n\nBody',
      tags: [{ id: 'tag-1', name: 'ai', slug: 'ai' }],
      stats: { helpfulCount: 7, notHelpfulCount: 2, total: 9 },
    });
  });

  it('hides drafts, archived and unknown slugs behind a 404', async () => {
    prisma.article.findUnique.mockResolvedValue(null);

    await expect(service.getArticleBySlug('draft-article')).rejects.toThrow(
      new NotFoundException('Article not found'),
    );
    expect(prisma.articleFeedback.groupBy).not.toHaveBeenCalled();
  });

  it('never exposes internal fields or author emails', () => {
    for (const select of [publicArticleListSelect, publicArticleDetailSelect]) {
      expect(select).not.toHaveProperty('status');
      expect(select).not.toHaveProperty('authorId');
      expect(select).not.toHaveProperty('coverImagePublicId');
      expect(select.author.select).not.toHaveProperty('email');
      expect(select.author.select).not.toHaveProperty('id');
    }
    expect(publicArticleListSelect).not.toHaveProperty('content');
  });
});
