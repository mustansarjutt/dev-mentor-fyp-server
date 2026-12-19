import { AiProviderError, type AiProvider } from '@app/ai';
import {
  AiReviewStatus,
  CommentSeverity,
  Language,
  ReviewVerdict,
  SnippetStatus,
  TagSource,
  type PrismaService,
} from '@app/prisma';
import type { TagsService } from '../readonly-modules/tags/tags.service';
import type { AiReviewEventsService } from './ai-review-events.service';
import type { AiReviewOutput } from './ai-review.schema';
import { AiReviewService } from './ai-review.service';

const SNIPPET_ID = 'snippet-1';
const REVISION = 2;

const buildOutput = (overrides: Partial<AiReviewOutput> = {}) =>
  ({
    isValidSubmission: true,
    rejectionReason: null,
    verdict: ReviewVerdict.GOOD,
    score: 88,
    summary: 'Clean and correct.',
    strengths: ['Clear naming'],
    improvements: [],
    inlineComments: [
      {
        startLine: 1,
        endLine: 1,
        severity: CommentSeverity.PRAISE,
        body: 'Nice constant',
        suggestedCode: null,
      },
      {
        startLine: 7,
        endLine: 9,
        severity: CommentSeverity.ISSUE,
        body: 'Out of range',
        suggestedCode: null,
      },
    ],
    refactoredCode: null,
    suggestedTagSlugs: ['javascript'],
    ...overrides,
  }) satisfies AiReviewOutput;

describe('AiReviewService', () => {
  const tx = {
    codeSnippet: { updateMany: jest.fn() },
    aiReview: { update: jest.fn() },
    snippetTag: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    aiReview: { updateMany: jest.fn() },
    codeSnippet: { findUnique: jest.fn() },
    tag: { findMany: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  const generateStructured = jest.fn();
  const provider = { name: 'test', generateStructured } as AiProvider;
  const tagsService = { getCatalog: jest.fn() };
  const events = { publish: jest.fn() };

  const service = new AiReviewService(
    prisma as unknown as PrismaService,
    provider,
    tagsService as unknown as TagsService,
    events as unknown as AiReviewEventsService,
  );

  const respondWith = (output: AiReviewOutput) =>
    generateStructured.mockResolvedValueOnce({
      data: output,
      provider: 'test',
      model: 'test-model',
      usage: { inputTokens: 120, outputTokens: 80 },
      latencyMs: 900,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.aiReview.updateMany.mockResolvedValue({ count: 1 });
    prisma.codeSnippet.findUnique.mockResolvedValue({
      title: 'Sum',
      language: Language.JAVASCRIPT,
      code: 'const a = 1;\nconsole.log(a);',
      description: 'Adds numbers',
    });
    prisma.tag.findMany.mockResolvedValue([{ id: 'tag-js' }]);
    tagsService.getCatalog.mockResolvedValue([
      { id: 'tag-js', name: 'javascript', slug: 'javascript' },
    ]);
    tx.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
  });

  it('completes a valid review and moves the snippet to the mentor queue', async () => {
    respondWith(buildOutput());

    await expect(service.review(SNIPPET_ID, REVISION)).resolves.toBe(
      'completed',
    );

    expect(prisma.aiReview.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          snippet: { revision: REVISION, status: SnippetStatus.PENDING_AI },
        }) as unknown,
      }),
    );
    expect(tx.codeSnippet.updateMany).toHaveBeenCalledWith({
      where: {
        id: SNIPPET_ID,
        revision: REVISION,
        status: SnippetStatus.PENDING_AI,
      },
      data: { status: SnippetStatus.AWAITING_MENTOR },
    });

    const [{ data }] = tx.aiReview.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data).toMatchObject({
      status: AiReviewStatus.COMPLETED,
      verdict: ReviewVerdict.GOOD,
      score: 88,
      rejectionReason: null,
      model: 'test-model',
      inputTokens: 120,
      outputTokens: 80,
      latencyMs: 900,
      inlineComments: {
        deleteMany: {},
        createMany: {
          data: [expect.objectContaining({ startLine: 1, endLine: 1 })],
        },
      },
    });

    expect(tx.snippetTag.deleteMany).toHaveBeenCalledWith({
      where: { snippetId: SNIPPET_ID, source: TagSource.AI },
    });
    expect(tx.snippetTag.createMany).toHaveBeenCalledWith({
      data: [{ snippetId: SNIPPET_ID, tagId: 'tag-js', source: TagSource.AI }],
      skipDuplicates: true,
    });
    expect(events.publish).toHaveBeenLastCalledWith({
      snippetId: SNIPPET_ID,
      revision: REVISION,
      aiStatus: AiReviewStatus.COMPLETED,
      snippetStatus: SnippetStatus.AWAITING_MENTOR,
    });
  });

  it('rejects junk submissions without adding tags', async () => {
    respondWith(
      buildOutput({
        isValidSubmission: false,
        rejectionReason: 'This is prose, not code.',
      }),
    );

    await expect(service.review(SNIPPET_ID, REVISION)).resolves.toBe(
      'completed',
    );

    expect(tx.codeSnippet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: SnippetStatus.REJECTED },
      }),
    );
    expect(tx.aiReview.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rejectionReason: 'This is prose, not code.',
        }) as unknown,
      }),
    );
    expect(prisma.tag.findMany).not.toHaveBeenCalled();
    expect(tx.snippetTag.createMany).not.toHaveBeenCalled();
  });

  it('skips an outdated job without calling the provider', async () => {
    prisma.aiReview.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.review(SNIPPET_ID, REVISION)).resolves.toBe('stale');

    expect(generateStructured).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('discards the result when the snippet changed during the review', async () => {
    respondWith(buildOutput());
    tx.codeSnippet.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.review(SNIPPET_ID, REVISION)).resolves.toBe('stale');

    expect(tx.aiReview.update).not.toHaveBeenCalled();
    expect(events.publish).toHaveBeenCalledTimes(1);
  });

  it('propagates provider errors', async () => {
    const error = new AiProviderError('server', 'Gemini is down');
    generateStructured.mockRejectedValueOnce(error);

    await expect(service.review(SNIPPET_ID, REVISION)).rejects.toBe(error);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('marks a failed review and releases the snippet to mentors', async () => {
    await service.markFailed(SNIPPET_ID, REVISION, 'Gemini is down');

    expect(tx.codeSnippet.updateMany).toHaveBeenCalledWith({
      where: {
        id: SNIPPET_ID,
        revision: REVISION,
        status: SnippetStatus.PENDING_AI,
      },
      data: { status: SnippetStatus.AWAITING_MENTOR },
    });
    expect(tx.aiReview.update).toHaveBeenCalledWith({
      where: { snippetId: SNIPPET_ID },
      data: expect.objectContaining({
        status: AiReviewStatus.FAILED,
        lastError: 'Gemini is down',
      }) as unknown,
    });
    expect(events.publish).toHaveBeenCalledWith({
      snippetId: SNIPPET_ID,
      revision: REVISION,
      aiStatus: AiReviewStatus.FAILED,
      snippetStatus: SnippetStatus.AWAITING_MENTOR,
    });
  });
});
