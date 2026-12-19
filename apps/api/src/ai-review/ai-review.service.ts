import { AI_PROVIDER, type AiProvider } from '@app/ai';
import {
  AiReviewStatus,
  PrismaService,
  SnippetStatus,
  TagSource,
} from '@app/prisma';
import { Inject, Injectable } from '@nestjs/common';
import { MENTOR_CLAIMABLE_STATUS } from '../code-snippet/code-snippet.constants';
import { TagsService } from '../readonly-modules/tags/tags.service';
import { AiReviewEventsService } from './ai-review-events.service';
import {
  ACTIVE_AI_REVIEW_STATUSES,
  AI_REVIEW_MAX_OUTPUT_TOKENS,
  AI_REVIEW_PROMPT_VERSION,
  MAX_AI_ERROR_LENGTH,
} from './ai-review.constants';
import { sanitizeAiReview } from './ai-review.mapper';
import {
  AI_REVIEW_SYSTEM_PROMPT,
  buildAiReviewPrompt,
} from './ai-review.prompt';
import { aiReviewOutputSchema } from './ai-review.schema';
import type { AiReviewOutcome } from './ai-review.types';

@Injectable()
export class AiReviewService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
    private readonly tagsService: TagsService,
    private readonly events: AiReviewEventsService,
  ) {}

  async review(snippetId: string, revision: number): Promise<AiReviewOutcome> {
    const { count } = await this.prisma.aiReview.updateMany({
      where: {
        snippetId,
        status: { in: ACTIVE_AI_REVIEW_STATUSES },
        snippet: { revision, status: SnippetStatus.PENDING_AI },
      },
      data: {
        status: AiReviewStatus.PROCESSING,
        attempts: { increment: 1 },
        startedAt: new Date(),
      },
    });

    if (count === 0) {
      return 'stale';
    }

    await this.events.publish({
      snippetId,
      revision,
      aiStatus: AiReviewStatus.PROCESSING,
      snippetStatus: SnippetStatus.PENDING_AI,
    });

    const snippet = await this.prisma.codeSnippet.findUnique({
      where: { id: snippetId },
      select: { title: true, language: true, code: true, description: true },
    });

    if (!snippet) {
      return 'stale';
    }

    const catalog = await this.tagsService.getCatalog();
    const result = await this.aiProvider.generateStructured({
      system: AI_REVIEW_SYSTEM_PROMPT,
      prompt: buildAiReviewPrompt({
        ...snippet,
        allowedTagSlugs: catalog.map((tag) => tag.slug),
      }),
      schema: aiReviewOutputSchema,
      maxOutputTokens: AI_REVIEW_MAX_OUTPUT_TOKENS,
    });

    const { isValid, tagSlugs, inlineComments, ...content } = sanitizeAiReview(
      result.data,
      snippet,
    );
    const tags = tagSlugs.length
      ? await this.prisma.tag.findMany({
          where: { slug: { in: tagSlugs } },
          select: { id: true },
        })
      : [];
    const snippetStatus = isValid
      ? MENTOR_CLAIMABLE_STATUS
      : SnippetStatus.REJECTED;

    const saved = await this.prisma.$transaction(async (tx) => {
      const { count: updated } = await tx.codeSnippet.updateMany({
        where: { id: snippetId, revision, status: SnippetStatus.PENDING_AI },
        data: { status: snippetStatus },
      });

      if (updated === 0) {
        return false;
      }

      await tx.aiReview.update({
        where: { snippetId },
        data: {
          ...content,
          status: AiReviewStatus.COMPLETED,
          lastError: null,
          provider: result.provider,
          model: result.model,
          promptVersion: AI_REVIEW_PROMPT_VERSION,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          latencyMs: result.latencyMs,
          completedAt: new Date(),
          inlineComments: {
            deleteMany: {},
            createMany: { data: inlineComments },
          },
        },
      });

      await tx.snippetTag.deleteMany({
        where: { snippetId, source: TagSource.AI },
      });

      if (tags.length) {
        await tx.snippetTag.createMany({
          data: tags.map(({ id }) => ({
            snippetId,
            tagId: id,
            source: TagSource.AI,
          })),
          skipDuplicates: true,
        });
      }

      return true;
    });

    if (!saved) {
      return 'stale';
    }

    await this.events.publish({
      snippetId,
      revision,
      aiStatus: AiReviewStatus.COMPLETED,
      snippetStatus,
    });

    return 'completed';
  }

  async markFailed(
    snippetId: string,
    revision: number,
    reason: string,
  ): Promise<void> {
    const failed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.codeSnippet.updateMany({
        where: { id: snippetId, revision, status: SnippetStatus.PENDING_AI },
        data: { status: MENTOR_CLAIMABLE_STATUS },
      });

      if (count === 0) {
        return false;
      }

      await tx.aiReview.update({
        where: { snippetId },
        data: {
          status: AiReviewStatus.FAILED,
          lastError: reason.slice(0, MAX_AI_ERROR_LENGTH),
          completedAt: new Date(),
        },
      });

      return true;
    });

    if (failed) {
      await this.events.publish({
        snippetId,
        revision,
        aiStatus: AiReviewStatus.FAILED,
        snippetStatus: MENTOR_CLAIMABLE_STATUS,
      });
    }
  }
}
