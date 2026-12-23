import type { Prisma } from '@app/prisma';
import {
  ARTICLE_SLUG_BASE_MAX_LENGTH,
  ARTICLE_SLUG_PATTERN,
} from './articles.constants';
import {
  estimateReadingTime,
  getFeedbackStatsByArticle,
  slugify,
  withSlugSuffix,
} from './articles.utils';

describe('slugify', () => {
  it.each([
    [
      'GPT-5 Is Here: What Developers Need to Know',
      'gpt-5-is-here-what-developers-need-to-know',
    ],
    ["What's new in C# 13", 'whats-new-in-c-13'],
    ['It\u2019s curly', 'its-curly'],
    ['C++26 lands  with   reflection', 'c-26-lands-with-reflection'],
    ['Node.js 24 ships', 'node-js-24-ships'],
    ['Café & Résumé: Ünïcödé', 'cafe-resume-unicode'],
    ['  --Leading and trailing--  ', 'leading-and-trailing'],
  ])('turns %p into %p', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it.each(['اردو میں ٹیکنالوجی کی خبریں', '🚀🔥', '!!!'])(
    'falls back to "article" when %p has no latin letters or digits',
    (title) => {
      expect(slugify(title)).toBe('article');
    },
  );

  it('caps the length without leaving a trailing hyphen', () => {
    const slug = slugify('word '.repeat(40));

    expect(slug.length).toBeLessThanOrEqual(ARTICLE_SLUG_BASE_MAX_LENGTH);
    expect(slug).toMatch(ARTICLE_SLUG_PATTERN);
  });
});

describe('withSlugSuffix', () => {
  it('appends six random hex characters', () => {
    const slug = withSlugSuffix('gpt-5-is-here');

    expect(slug).toMatch(/^gpt-5-is-here-[0-9a-f]{6}$/);
    expect(slug).toMatch(ARTICLE_SLUG_PATTERN);
  });
});

describe('estimateReadingTime', () => {
  it.each([
    ['', 1],
    ['word '.repeat(200), 1],
    ['word '.repeat(201), 2],
    ['word '.repeat(1000), 5],
  ])('estimates %#', (markdown, minutes) => {
    expect(estimateReadingTime(markdown)).toBe(minutes);
  });

  it('ignores markdown syntax and link targets', () => {
    const longUrl = `https://example.com/${'a-'.repeat(500)}`;
    const markdown = `## Heading\n\n${'word '.repeat(197)}[link](${longUrl}) ![](${longUrl}) **x**`;

    expect(estimateReadingTime(markdown)).toBe(1);
  });
});

describe('getFeedbackStatsByArticle', () => {
  const client = { articleFeedback: { groupBy: jest.fn() } };
  const typedClient = client as unknown as Pick<
    Prisma.TransactionClient,
    'articleFeedback'
  >;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not query when there are no articles', async () => {
    await expect(getFeedbackStatsByArticle(typedClient, [])).resolves.toEqual(
      new Map(),
    );
    expect(client.articleFeedback.groupBy).not.toHaveBeenCalled();
  });

  it('merges helpful and not helpful counts per article', async () => {
    client.articleFeedback.groupBy.mockResolvedValue([
      { articleId: 'a', helpful: true, _count: { _all: 3 } },
      { articleId: 'a', helpful: false, _count: { _all: 1 } },
      { articleId: 'b', helpful: false, _count: { _all: 2 } },
    ]);

    const stats = await getFeedbackStatsByArticle(typedClient, ['a', 'b', 'c']);

    expect(client.articleFeedback.groupBy).toHaveBeenCalledWith({
      by: ['articleId', 'helpful'],
      where: { articleId: { in: ['a', 'b', 'c'] } },
      _count: { _all: true },
    });
    expect(stats.get('a')).toEqual({
      helpfulCount: 3,
      notHelpfulCount: 1,
      total: 4,
    });
    expect(stats.get('b')).toEqual({
      helpfulCount: 0,
      notHelpfulCount: 2,
      total: 2,
    });
    expect(stats.get('c')).toBeUndefined();
  });
});
