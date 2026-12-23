import { ArticleStatus, Prisma, type PrismaService } from '@app/prisma';
import { NotFoundException } from '@nestjs/common';
import { myFeedbackSelect } from './article-feedback.select';
import { ArticleFeedbackService } from './article-feedback.service';

const USER_ID = 'user-1';
const ARTICLE_ID = 'article-1';
const KEY = { articleId_userId: { articleId: ARTICLE_ID, userId: USER_ID } };

const feedback = {
  helpful: true,
  comment: 'Great read',
  createdAt: new Date('2026-12-12T00:00:00Z'),
  updatedAt: new Date('2026-12-12T00:00:00Z'),
};

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('Database error', {
    code,
    clientVersion: 'test',
  });

describe('ArticleFeedbackService', () => {
  const prisma = {
    article: { findUnique: jest.fn() },
    articleFeedback: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
      groupBy: jest.fn(),
    },
  };
  const service = new ArticleFeedbackService(
    prisma as unknown as PrismaService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.article.findUnique.mockResolvedValue({ id: ARTICLE_ID });
    prisma.articleFeedback.upsert.mockResolvedValue(feedback);
    prisma.articleFeedback.findUnique.mockResolvedValue(feedback);
    prisma.articleFeedback.deleteMany.mockResolvedValue({ count: 1 });
    prisma.articleFeedback.groupBy.mockResolvedValue([]);
  });

  it('saves feedback on a published article and returns fresh stats', async () => {
    prisma.articleFeedback.groupBy.mockResolvedValue([
      { helpful: true, _count: { _all: 5 } },
      { helpful: false, _count: { _all: 1 } },
    ]);

    const result = await service.upsertFeedback(USER_ID, ARTICLE_ID, {
      helpful: true,
      comment: 'Great read',
    });

    expect(prisma.article.findUnique).toHaveBeenCalledWith({
      where: { id: ARTICLE_ID, status: ArticleStatus.PUBLISHED },
      select: { id: true },
    });
    expect(prisma.articleFeedback.upsert).toHaveBeenCalledWith({
      where: KEY,
      create: {
        articleId: ARTICLE_ID,
        userId: USER_ID,
        helpful: true,
        comment: 'Great read',
      },
      update: { helpful: true, comment: 'Great read' },
      select: myFeedbackSelect,
    });
    expect(result).toEqual({
      message: 'Feedback saved',
      data: {
        feedback,
        stats: { helpfulCount: 5, notHelpfulCount: 1, total: 6 },
      },
    });
  });

  it('stores a missing comment as null so a resubmission replaces it', async () => {
    await service.upsertFeedback(USER_ID, ARTICLE_ID, { helpful: false });

    expect(prisma.articleFeedback.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ comment: null }) as unknown,
        update: { helpful: false, comment: null },
      }),
    );
  });

  it('refuses feedback for draft, archived or missing articles', async () => {
    prisma.article.findUnique.mockResolvedValue(null);

    await expect(
      service.upsertFeedback(USER_ID, ARTICLE_ID, { helpful: true }),
    ).rejects.toThrow(new NotFoundException('Article not found'));
    expect(prisma.articleFeedback.upsert).not.toHaveBeenCalled();
  });

  it('retries once when a concurrent first submission wins the insert', async () => {
    prisma.articleFeedback.upsert
      .mockRejectedValueOnce(prismaError('P2002'))
      .mockResolvedValueOnce(feedback);

    await expect(
      service.upsertFeedback(USER_ID, ARTICLE_ID, { helpful: true }),
    ).resolves.toMatchObject({ data: { feedback } });
    expect(prisma.articleFeedback.upsert).toHaveBeenCalledTimes(2);
  });

  it('returns 404 when the article is deleted mid-request, without retrying', async () => {
    prisma.articleFeedback.upsert.mockRejectedValue(prismaError('P2003'));

    await expect(
      service.upsertFeedback(USER_ID, ARTICLE_ID, { helpful: true }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.articleFeedback.upsert).toHaveBeenCalledTimes(1);
  });

  it('propagates unexpected database failures', async () => {
    const failure = new Error('Database down');
    prisma.articleFeedback.upsert.mockRejectedValue(failure);

    await expect(
      service.upsertFeedback(USER_ID, ARTICLE_ID, { helpful: true }),
    ).rejects.toBe(failure);
  });

  it('returns my feedback, or null when I have not given any', async () => {
    prisma.articleFeedback.findUnique
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);

    await expect(service.getMyFeedback(USER_ID, ARTICLE_ID)).resolves.toEqual({
      data: feedback,
    });
    await expect(service.getMyFeedback(USER_ID, ARTICLE_ID)).resolves.toEqual({
      data: null,
    });
    expect(prisma.articleFeedback.findUnique).toHaveBeenCalledWith({
      where: KEY,
      select: myFeedbackSelect,
    });
  });

  it('removes only my feedback and is safe to repeat', async () => {
    prisma.articleFeedback.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.deleteMyFeedback(USER_ID, ARTICLE_ID),
    ).resolves.toEqual({
      message: 'Feedback removed',
      data: { stats: { helpfulCount: 0, notHelpfulCount: 0, total: 0 } },
    });
    expect(prisma.articleFeedback.deleteMany).toHaveBeenCalledWith({
      where: { articleId: ARTICLE_ID, userId: USER_ID },
    });
  });
});
