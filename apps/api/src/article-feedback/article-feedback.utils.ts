import type { Prisma } from '@app/prisma';

export interface FeedbackStats {
  helpfulCount: number;
  notHelpfulCount: number;
  total: number;
}

export async function getArticleFeedbackStats(
  client: Pick<Prisma.TransactionClient, 'articleFeedback'>,
  articleId: string,
): Promise<FeedbackStats> {
  const groups = await client.articleFeedback.groupBy({
    by: ['helpful'],
    where: { articleId },
    _count: { _all: true },
  });

  const helpfulCount = groups.find((group) => group.helpful)?._count._all ?? 0;
  const notHelpfulCount =
    groups.find((group) => !group.helpful)?._count._all ?? 0;

  return {
    helpfulCount,
    notHelpfulCount,
    total: helpfulCount + notHelpfulCount,
  };
}
