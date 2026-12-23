import { paginationArgs, paginationMeta } from '@app/common';
import { ArticleStatus, Prisma, PrismaService } from '@app/prisma';
import { Injectable, NotFoundException } from '@nestjs/common';
import { getArticleFeedbackStats } from '../../article-feedback/article-feedback.utils';
import { ARTICLE_NOT_FOUND_MESSAGE } from './articles.constants';
import {
  publicArticleDetailSelect,
  publicArticleListSelect,
} from './articles.select';
import { formatArticle } from './articles.utils';
import { GetArticlesQueryDto } from './dto/get-articles-query.dto';

@Injectable()
export class ArticlesService {
  constructor(private readonly prisma: PrismaService) {}

  async getArticles(query: GetArticlesQueryDto) {
    const { search, tagId, featured } = query;
    const where: Prisma.ArticleWhereInput = {
      status: ArticleStatus.PUBLISHED,
    };

    if (tagId) where.tags = { some: { tagId } };
    if (featured !== undefined) where.isFeatured = featured;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { excerpt: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        select: publicArticleListSelect,
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      data: articles.map((article) => formatArticle(article)),
      meta: paginationMeta(total, query),
    };
  }

  async getArticleBySlug(slug: string) {
    const article = await this.prisma.article.findUnique({
      where: { slug, status: ArticleStatus.PUBLISHED },
      select: publicArticleDetailSelect,
    });

    if (!article) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    const stats = await getArticleFeedbackStats(this.prisma, article.id);

    return { data: { ...formatArticle(article), stats } };
  }
}
