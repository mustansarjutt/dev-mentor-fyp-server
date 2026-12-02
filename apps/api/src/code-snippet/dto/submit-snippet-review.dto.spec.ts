import 'reflect-metadata';
import { CommentSeverity, ReviewVerdict } from '@app/prisma';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  MAX_INLINE_COMMENT_BODY_LENGTH,
  MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH,
  MAX_REVIEW_INLINE_COMMENTS,
  MAX_REVIEW_REFACTORED_CODE_LENGTH,
  MAX_REVIEW_SECTION_LENGTH,
  MAX_REVIEW_SUMMARY_LENGTH,
} from '../code-snippet.constants';
import {
  ReviewInlineCommentDto,
  SubmitSnippetReviewDto,
} from './submit-snippet-review.dto';

describe('SubmitSnippetReviewDto', () => {
  const validBody = {
    verdict: ReviewVerdict.NEEDS_IMPROVEMENT,
    summary: 'Consider using a Set to avoid O(n^2) duplicate detection.',
  };
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function transform(payload: Record<string, unknown>) {
    return pipe.transform(payload, {
      type: 'body',
      metatype: SubmitSnippetReviewDto,
    }) as Promise<SubmitSnippetReviewDto>;
  }

  it('accepts a minimal review with verdict and summary only', async () => {
    const result = await transform({
      verdict: ' good ',
      summary: '  Clean and readable implementation.  ',
    });

    expect(result).toEqual({
      verdict: ReviewVerdict.GOOD,
      summary: 'Clean and readable implementation.',
      strengths: undefined,
      improvements: undefined,
      refactoredCode: undefined,
      inlineComments: undefined,
    });
  });

  it('accepts optional sections and inline comments while preserving code indentation', async () => {
    const refactoredCode =
      '  const seen = new Set<number>();\n  return values;\n';
    const suggestedCode = '  const seen = new Set(items);\n';

    const result = await transform({
      verdict: ' needs_improvement ',
      summary: '  Use a Set for linear-time lookups. ',
      strengths: '  Clear naming and type annotations. ',
      improvements: '  Reduce nested indexOf calls. ',
      refactoredCode,
      inlineComments: [
        {
          startLine: 1,
          endLine: 3,
          severity: ' warning ',
          body: '  indexOf inside filter is O(n^2).  ',
          suggestedCode,
        },
        {
          startLine: 4,
          endLine: 4,
          body: '  Nice return type.  ',
        },
      ],
    });

    expect(result.verdict).toBe(ReviewVerdict.NEEDS_IMPROVEMENT);
    expect(result.summary).toBe('Use a Set for linear-time lookups.');
    expect(result.strengths).toBe('Clear naming and type annotations.');
    expect(result.improvements).toBe('Reduce nested indexOf calls.');
    expect(result.refactoredCode).toBe(refactoredCode);
    expect(result.inlineComments).toHaveLength(2);
    expect(result.inlineComments?.[0]).toBeInstanceOf(ReviewInlineCommentDto);
    expect(result.inlineComments?.[0]).toEqual({
      startLine: 1,
      endLine: 3,
      severity: CommentSeverity.WARNING,
      body: 'indexOf inside filter is O(n^2).',
      suggestedCode,
    });
    expect(result.inlineComments?.[1]).toEqual({
      startLine: 4,
      endLine: 4,
      severity: undefined,
      body: 'Nice return type.',
      suggestedCode: undefined,
    });
  });

  it('normalizes blank or null optional fields to undefined and accepts empty inlineComments', async () => {
    const result = await transform({
      ...validBody,
      strengths: '   ',
      improvements: null,
      refactoredCode: '  \n\t ',
      inlineComments: [],
    });

    expect(result.strengths).toBeUndefined();
    expect(result.improvements).toBeUndefined();
    expect(result.refactoredCode).toBeUndefined();
    expect(result.inlineComments).toEqual([]);
  });

  it('normalizes blank or null suggestedCode inside inline comments to undefined', async () => {
    const result = await transform({
      ...validBody,
      inlineComments: [
        { startLine: 1, endLine: 1, body: 'Looks good', suggestedCode: '   ' },
        { startLine: 2, endLine: 2, body: 'Also good', suggestedCode: null },
      ],
    });

    expect(result.inlineComments?.[0].suggestedCode).toBeUndefined();
    expect(result.inlineComments?.[1].suggestedCode).toBeUndefined();
  });

  it('accepts up to the maximum number of inline comments', async () => {
    const inlineComments = Array.from(
      { length: MAX_REVIEW_INLINE_COMMENTS },
      (_, index) => ({
        startLine: index + 1,
        endLine: index + 1,
        body: `Comment ${index + 1}`,
      }),
    );

    const result = await transform({
      ...validBody,
      inlineComments,
    });

    expect(result.inlineComments).toHaveLength(MAX_REVIEW_INLINE_COMMENTS);
  });

  it.each([
    { verdict: undefined },
    { verdict: null },
    { verdict: '' },
    { verdict: '   ' },
    { verdict: 'EXCELLENT' },
    { verdict: 123 },
    { verdict: ['GOOD'] },
    { summary: undefined },
    { summary: null },
    { summary: '' },
    { summary: '   ' },
    { summary: 123 },
    { summary: {} },
    { summary: 'a'.repeat(MAX_REVIEW_SUMMARY_LENGTH + 1) },
    { strengths: 123 },
    { strengths: ['good'] },
    { strengths: 'a'.repeat(MAX_REVIEW_SECTION_LENGTH + 1) },
    { improvements: true },
    { improvements: 'a'.repeat(MAX_REVIEW_SECTION_LENGTH + 1) },
    { refactoredCode: 42 },
    { refactoredCode: 'a'.repeat(MAX_REVIEW_REFACTORED_CODE_LENGTH + 1) },
    { inlineComments: null },
    { inlineComments: '' },
    { inlineComments: {} },
    {
      inlineComments: {
        0: { startLine: 1, endLine: 1, body: 'Comment' },
        length: 1,
      },
    },
    { inlineComments: [null] },
    { inlineComments: [42] },
    { inlineComments: ['comment'] },
    { inlineComments: [[]] },
    {
      inlineComments: Array.from(
        { length: MAX_REVIEW_INLINE_COMMENTS + 1 },
        (_, index) => ({
          startLine: index + 1,
          endLine: index + 1,
          body: `Comment ${index + 1}`,
        }),
      ),
    },
  ])('rejects invalid review body (%p)', async (overrides) => {
    await expect(transform({ ...validBody, ...overrides })).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each([
    { startLine: 0, endLine: 1, body: 'Invalid start' },
    { startLine: -1, endLine: 1, body: 'Negative start' },
    { startLine: 1.5, endLine: 2, body: 'Float start' },
    { startLine: true, endLine: 2, body: 'Boolean start' },
    { startLine: '1', endLine: 2, body: 'String start' },
    { startLine: 3, endLine: 2, body: 'endLine before startLine' },
    { startLine: 1, endLine: 0, body: 'Zero endLine' },
    { startLine: 1, endLine: 2.5, body: 'Float endLine' },
    { startLine: 1, endLine: '2', body: 'String endLine' },
    { startLine: 1, endLine: 1, severity: null, body: 'Null severity' },
    { startLine: 1, endLine: 1, severity: '', body: 'Empty severity' },
    { startLine: 1, endLine: 1, severity: 'CRITICAL', body: 'Unknown enum' },
    { startLine: 1, endLine: 1, severity: 1, body: 'Numeric severity' },
    { startLine: 1, endLine: 1, body: '' },
    { startLine: 1, endLine: 1, body: '   ' },
    { startLine: 1, endLine: 1, body: 123 },
    {
      startLine: 1,
      endLine: 1,
      body: 'a'.repeat(MAX_INLINE_COMMENT_BODY_LENGTH + 1),
    },
    { startLine: 1, endLine: 1, body: 'Valid', suggestedCode: 123 },
    {
      startLine: 1,
      endLine: 1,
      body: 'Valid',
      suggestedCode: 'a'.repeat(MAX_INLINE_COMMENT_SUGGESTED_CODE_LENGTH + 1),
    },
  ])('rejects invalid inline comment (%p)', async (comment) => {
    await expect(
      transform({ ...validBody, inlineComments: [comment] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects non-whitelisted fields on the review and nested inline comments', async () => {
    await expect(
      transform({ ...validBody, mentorId: 'mentor-1' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      transform({ ...validBody, status: 'COMPLETED' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      transform({
        ...validBody,
        inlineComments: [
          {
            startLine: 1,
            endLine: 1,
            body: 'Check this line',
            reviewId: 'r1',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
