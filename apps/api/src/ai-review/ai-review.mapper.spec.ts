import { CommentSeverity, Language, ReviewVerdict } from '@app/prisma';
import { sanitizeAiReview } from './ai-review.mapper';
import type { AiReviewOutput } from './ai-review.schema';

const snippet = {
  code: 'const a = 1;\nconst b = 2;\nconsole.log(a + b);\n',
  language: Language.JAVASCRIPT,
};

const comment = (startLine: number, endLine: number, body = 'Comment') => ({
  startLine,
  endLine,
  severity: CommentSeverity.SUGGESTION,
  body,
  suggestedCode: null,
});

const buildOutput = (overrides: Partial<AiReviewOutput> = {}) =>
  ({
    isValidSubmission: true,
    rejectionReason: null,
    verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
    score: 65,
    summary: '  Works, but could be clearer.  ',
    strengths: ['Readable names', ' '],
    improvements: ['Extract a function'],
    inlineComments: [comment(1, 2)],
    refactoredCode: null,
    suggestedTagSlugs: [],
    ...overrides,
  }) satisfies AiReviewOutput;

describe('sanitizeAiReview', () => {
  it('keeps valid content and formats lists as markdown', () => {
    const review = sanitizeAiReview(buildOutput(), snippet);

    expect(review).toMatchObject({
      isValid: true,
      rejectionReason: null,
      verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
      score: 65,
      summary: 'Works, but could be clearer.',
      strengths: '- Readable names',
      improvements: '- Extract a function',
    });
    expect(review.inlineComments).toEqual([comment(1, 2)]);
  });

  it('drops inline comments with invalid or out-of-range lines', () => {
    const review = sanitizeAiReview(
      buildOutput({
        inlineComments: [
          comment(1, 1),
          comment(3, 2),
          comment(2, 4),
          comment(3, 3, '   '),
        ],
      }),
      snippet,
    );

    expect(review.inlineComments).toEqual([comment(1, 1)]);
  });

  it('normalizes and de-duplicates tag slugs', () => {
    const review = sanitizeAiReview(
      buildOutput({ suggestedTagSlugs: [' React ', 'react', 'hooks'] }),
      snippet,
    );

    expect(review.tagSlugs).toEqual(['react', 'hooks']);
  });

  it('drops refactored code that exceeds the limit instead of cutting it', () => {
    const review = sanitizeAiReview(
      buildOutput({ refactoredCode: 'x'.repeat(5000) }),
      snippet,
    );

    expect(review.refactoredCode).toBeNull();
  });

  it('returns an empty rejection with a default reason for junk', () => {
    const review = sanitizeAiReview(
      buildOutput({
        isValidSubmission: false,
        rejectionReason: null,
        suggestedTagSlugs: ['react'],
      }),
      snippet,
    );

    expect(review).toMatchObject({
      isValid: false,
      verdict: ReviewVerdict.CRITICAL_ISSUES,
      score: 0,
      strengths: null,
      improvements: null,
      inlineComments: [],
      tagSlugs: [],
    });
    expect(review.rejectionReason).toContain('JavaScript');
  });
});
