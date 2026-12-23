import { paginationArgs, paginationMeta } from '@app/common';
import { Prisma, PrismaService } from '@app/prisma';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ARTICLE_NOT_FOUND_MESSAGE } from './articles.constants';
import { adminFeedbackSelect } from './articles.select';
import { ListArticleFeedbackQueryDto } from './dto/list-article-feedback-query.dto';

@Injectable()
export class ArticleFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async getFeedback(articleId: string, query: ListArticleFeedbackQueryDto) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      select: { id: true },
    });

    if (!article) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    const { helpful, hasComment } = query;
    const where: Prisma.ArticleFeedbackWhereInput = { articleId };

    if (helpful !== undefined) where.helpful = helpful;
    if (hasComment !== undefined) {
      where.comment = hasComment ? { not: null } : null;
    }

    const [feedback, total] = await Promise.all([
      this.prisma.articleFeedback.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: adminFeedbackSelect,
      }),
      this.prisma.articleFeedback.count({ where }),
    ]);

    return {
      data: feedback,
      meta: paginationMeta(total, query),
    };
  }

  async deleteFeedback(articleId: string, feedbackId: string) {
    const { count } = await this.prisma.articleFeedback.deleteMany({
      where: { id: feedbackId, articleId },
    });

    if (count === 0) {
      throw new NotFoundException('Feedback not found');
    }

    return { message: 'Feedback deleted successfully' };
  }
}
