import type { Prisma } from '@app/prisma';
import { randomBytes } from 'node:crypto';
import {
  ARTICLE_SLUG_BASE_MAX_LENGTH,
  ARTICLE_SLUG_FALLBACK,
  ARTICLE_WORDS_PER_MINUTE,
} from './articles.constants';

export interface FeedbackStats {
  helpfulCount: number;
  notHelpfulCount: number;
  total: number;
}

export interface ArticleWithTags {
  tags: { tag: { id: string; name: string; slug: string } }[];
}

export function slugify(input: string) {
  const slug = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ARTICLE_SLUG_BASE_MAX_LENGTH)
    .replace(/-+$/, '');

  return slug || ARTICLE_SLUG_FALLBACK;
}

export function withSlugSuffix(slug: string) {
  return `${slug}-${randomBytes(3).toString('hex')}`;
}

export function estimateReadingTime(markdown: string) {
  const words = markdown
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/[#>*_`~|[\]()!-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  return Math.max(1, Math.ceil(words / ARTICLE_WORDS_PER_MINUTE));
}

export function formatArticle<T extends ArticleWithTags>(article: T) {
  return { ...article, tags: article.tags.map(({ tag }) => tag) };
}

export function emptyFeedbackStats(): FeedbackStats {
  return { helpfulCount: 0, notHelpfulCount: 0, total: 0 };
}

export async function getFeedbackStatsByArticle(
  client: Pick<Prisma.TransactionClient, 'articleFeedback'>,
  articleIds: string[],
) {
  const stats = new Map<string, FeedbackStats>();
  if (articleIds.length === 0) return stats;

  const groups = await client.articleFeedback.groupBy({
    by: ['articleId', 'helpful'],
    where: { articleId: { in: articleIds } },
    _count: { _all: true },
  });

  for (const { articleId, helpful, _count } of groups) {
    const entry = stats.get(articleId) ?? emptyFeedbackStats();
    if (helpful) entry.helpfulCount = _count._all;
    else entry.notHelpfulCount = _count._all;
    entry.total = entry.helpfulCount + entry.notHelpfulCount;
    stats.set(articleId, entry);
  }

  return stats;
}
