import { ArticleStatus, Prisma, PrismaService } from '@app/prisma';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ARTICLE_NOT_FOUND_MESSAGE } from '../readonly-modules/articles/articles.constants';
import { myFeedbackSelect } from './article-feedback.select';
import { getArticleFeedbackStats } from './article-feedback.utils';
import { UpsertArticleFeedbackDto } from './dto/upsert-article-feedback.dto';

interface FeedbackData {
  helpful: boolean;
  comment: string | null;
}

@Injectable()
export class ArticleFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertFeedback(
    userId: string,
    articleId: string,
    dto: UpsertArticleFeedbackDto,
  ) {
    await this.assertPublishedArticle(articleId);

    const feedback = await this.saveFeedback(userId, articleId, {
      helpful: dto.helpful,
      comment: dto.comment ?? null,
    });

    return {
      message: 'Feedback saved',
      data: {
        feedback,
        stats: await getArticleFeedbackStats(this.prisma, articleId),
      },
    };
  }

  async getMyFeedback(userId: string, articleId: string) {
    const feedback = await this.prisma.articleFeedback.findUnique({
      where: { articleId_userId: { articleId, userId } },
      select: myFeedbackSelect,
    });

    return { data: feedback };
  }

  async deleteMyFeedback(userId: string, articleId: string) {
    await this.prisma.articleFeedback.deleteMany({
      where: { articleId, userId },
    });

    return {
      message: 'Feedback removed',
      data: { stats: await getArticleFeedbackStats(this.prisma, articleId) },
    };
  }

  private async assertPublishedArticle(articleId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId, status: ArticleStatus.PUBLISHED },
      select: { id: true },
    });

    if (!article) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }
  }

  private async saveFeedback(
    userId: string,
    articleId: string,
    data: FeedbackData,
  ) {
    const upsert = () =>
      this.prisma.articleFeedback.upsert({
        where: { articleId_userId: { articleId, userId } },
        create: { articleId, userId, ...data },
        update: data,
        select: myFeedbackSelect,
      });

    try {
      return await upsert().catch((error: unknown) => {
        if (isPrismaError(error, 'P2002')) return upsert();
        throw error;
      });
    } catch (error) {
      if (isPrismaError(error, 'P2003')) {
        throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
      }
      throw error;
    }
  }
}

function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
