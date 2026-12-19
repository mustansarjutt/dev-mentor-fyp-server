import { paginationArgs, paginationMeta } from '@app/common';
import {
  AiReviewStatus,
  Language,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
  UserRole,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AiReviewQueueService } from '../ai-review/ai-review-queue.service';
import type { AuthUser } from '../auth/auth.types';
import {
  AI_REREVIEW_SNIPPET_STATUSES,
  AUTHOR_MUTABLE_SNIPPET_STATUSES,
  MENTOR_CLAIMABLE_STATUS,
  SUBMITTABLE_SNIPPET_STATUSES,
} from './code-snippet.constants';
import {
  snippetDetailInclude,
  userSnippetListInclude,
} from './code-snippet.select';
import { findSnippetStateOrThrow, formatSnippet } from './code-snippet.utils';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetMyCodeSnippetsQueryDto } from './dto/get-my-code-snippets-query.dto';
import { UpdateCodeSnippetDto } from './dto/update-code-snippet.dto';
import { SnippetReviewService } from './snippet-review.service';

const INVALID_TAG_ERROR_CODES = ['P2003', 'P2018', 'P2025'];

interface ReviewableSnippetContent {
  code: string;
  language: Language;
  description: string;
}

type LockedSnippet = ReviewableSnippetContent & { status: SnippetStatus };

@Injectable()
export class CodeSnippetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly snippetReviewService: SnippetReviewService,
    private readonly aiReviewQueue: AiReviewQueueService,
  ) {}

  async createCodeSnippet(userId: string, dto: CreateCodeSnippetDto) {
    const submit = !dto.saveAsDraft;
    const data: Prisma.CodeSnippetUncheckedCreateInput = {
      authorId: userId,
      title: dto.title,
      language: dto.language,
      code: dto.code,
      description: dto.description,
      status: submit ? SnippetStatus.PENDING_AI : SnippetStatus.DRAFT,
      submittedAt: submit ? new Date() : null,
      tags: {
        create: dto.tagIds.map((tagId) => ({
          source: TagSource.USER,
          tag: {
            connect: { id: tagId },
          },
        })),
      },
      ...(submit ? { aiReview: { create: {} } } : {}),
    };

    try {
      const snippet = await this.prisma.$transaction(async (tx) => {
        const created = await tx.codeSnippet.create({
          data,
          include: userSnippetListInclude,
        });

        if (submit) {
          await this.aiReviewQueue.assertWithinDailyQuota(userId);
        }

        return created;
      });

      if (submit) {
        await this.aiReviewQueue.enqueue(snippet.id, snippet.revision);
      }

      return {
        message: submit
          ? 'Code snippet submitted for AI review'
          : 'Code snippet saved as draft',
        data: formatSnippet(snippet),
      };
    } catch (error) {
      this.handleTagWriteError(error, dto.tagIds);
    }
  }

  async updateCodeSnippet(
    userId: string,
    snippetId: string,
    dto: UpdateCodeSnippetDto,
  ) {
    const { tagIds, ...fields } = dto;

    try {
      const { snippet, aiReviewRequested } = await this.prisma.$transaction(
        async (tx) => {
          const current = await this.lockAuthorSnippet(tx, userId, snippetId);

          if (!AUTHOR_MUTABLE_SNIPPET_STATUSES.includes(current.status)) {
            throw new ConflictException(
              this.lockedSnippetMessage('edit', current.status),
            );
          }

          const aiReviewRequested =
            AI_REREVIEW_SNIPPET_STATUSES.includes(current.status) &&
            hasReviewableChanges(current, fields);

          await tx.codeSnippet.update({
            where: { id: snippetId },
            data: { ...fields, updatedAt: new Date() },
          });

          if (tagIds) {
            await tx.snippetTag.deleteMany({
              where: { snippetId, source: TagSource.USER },
            });
            await tx.snippetTag.createMany({
              data: tagIds.map((tagId) => ({
                snippetId,
                tagId,
                source: TagSource.USER,
              })),
              skipDuplicates: true,
            });
          }

          if (aiReviewRequested) {
            await this.aiReviewQueue.assertWithinDailyQuota(userId);
            await this.restartAiReview(tx, snippetId, { resubmit: true });
          }

          const snippet = await tx.codeSnippet.findUniqueOrThrow({
            where: { id: snippetId },
            include: userSnippetListInclude,
          });

          return { snippet, aiReviewRequested };
        },
      );

      if (aiReviewRequested) {
        await this.aiReviewQueue.enqueue(snippet.id, snippet.revision);
      }

      return {
        message: aiReviewRequested
          ? 'Code snippet updated and sent for a new AI review'
          : 'Code snippet updated successfully',
        data: formatSnippet(snippet),
      };
    } catch (error) {
      this.handleTagWriteError(error, tagIds);
    }
  }

  async submitCodeSnippet(userId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockAuthorSnippet(tx, userId, snippetId);

      if (!SUBMITTABLE_SNIPPET_STATUSES.includes(current.status)) {
        throw new ConflictException(
          'Only draft or rejected code snippets can be submitted',
        );
      }

      await this.aiReviewQueue.assertWithinDailyQuota(userId);
      await this.restartAiReview(tx, snippetId, { resubmit: true });

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: userSnippetListInclude,
      });
    });

    await this.aiReviewQueue.enqueue(snippet.id, snippet.revision);

    return {
      message: 'Code snippet submitted for AI review',
      data: formatSnippet(snippet),
    };
  }

  async retryAiReview(userId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockAuthorSnippet(tx, userId, snippetId);
      const aiReview = await tx.aiReview.findUnique({
        where: { snippetId },
        select: { status: true },
      });

      if (
        current.status !== MENTOR_CLAIMABLE_STATUS ||
        aiReview?.status !== AiReviewStatus.FAILED
      ) {
        throw new ConflictException(
          'The AI review can only be retried after it has failed and before a mentor claims the code snippet',
        );
      }

      await this.aiReviewQueue.assertWithinDailyQuota(userId);
      await this.restartAiReview(tx, snippetId, { resubmit: false });

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: userSnippetListInclude,
      });
    });

    await this.aiReviewQueue.enqueue(snippet.id, snippet.revision);

    return {
      message: 'AI review restarted',
      data: formatSnippet(snippet),
    };
  }

  async deleteCodeSnippet(userId: string, snippetId: string) {
    const { count } = await this.prisma.codeSnippet.deleteMany({
      where: {
        id: snippetId,
        authorId: userId,
        status: { in: AUTHOR_MUTABLE_SNIPPET_STATUSES },
      },
    });

    if (count === 0) {
      const { status } = await findSnippetStateOrThrow(this.prisma, snippetId, {
        authorId: userId,
      });
      throw new ConflictException(this.lockedSnippetMessage('delete', status));
    }

    return {
      message: 'Code snippet deleted successfully',
    };
  }

  async getMyCodeSnippets(userId: string, query: GetMyCodeSnippetsQueryDto) {
    const { status, language } = query;

    const where: Prisma.CodeSnippetWhereInput = {
      authorId: userId,
      ...(status ? { status } : {}),
      ...(language ? { language } : {}),
    };

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: userSnippetListInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => formatSnippet(snippet)),
      meta: paginationMeta(count, query),
    };
  }

  async getCodeSnippetById(user: AuthUser, snippetId: string) {
    const snippet =
      user.role === UserRole.JUNIOR_DEVELOPER
        ? await this.prisma.codeSnippet.findFirst({
            where: { id: snippetId, authorId: user.id },
            include: snippetDetailInclude,
          })
        : await this.snippetReviewService.findMentorViewableSnippet(
            user.id,
            snippetId,
          );

    if (!snippet) {
      throw new NotFoundException('Code snippet not found');
    }

    return { data: formatSnippet(snippet) };
  }

  private async lockAuthorSnippet(
    tx: Prisma.TransactionClient,
    authorId: string,
    snippetId: string,
  ): Promise<LockedSnippet> {
    const [snippet] = await tx.$queryRaw<LockedSnippet[]>`
      SELECT "status", "code", "language", "description"
      FROM "CodeSnippet"
      WHERE "id" = ${snippetId} AND "authorId" = ${authorId}
      FOR UPDATE
    `;

    if (!snippet) {
      throw new NotFoundException('Code snippet not found');
    }

    return snippet;
  }

  private async restartAiReview(
    tx: Prisma.TransactionClient,
    snippetId: string,
    { resubmit }: { resubmit: boolean },
  ) {
    await tx.codeSnippet.update({
      where: { id: snippetId },
      data: {
        status: SnippetStatus.PENDING_AI,
        revision: { increment: 1 },
        ...(resubmit ? { submittedAt: new Date() } : {}),
      },
    });
    await tx.aiReview.deleteMany({ where: { snippetId } });
    await tx.aiReview.create({ data: { snippetId } });
  }

  private lockedSnippetMessage(
    action: 'edit' | 'delete',
    status: SnippetStatus,
  ) {
    if (status === SnippetStatus.UNDER_REVIEW) {
      return `Cannot ${action} a code snippet while it is under review`;
    }

    if (status === SnippetStatus.COMPLETED) {
      return `Cannot ${action} a completed code snippet`;
    }

    return `Cannot ${action} a code snippet in its current status`;
  }

  private handleTagWriteError(error: unknown, tagIds?: string[]): never {
    if (
      tagIds?.length &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      INVALID_TAG_ERROR_CODES.includes(error.code)
    ) {
      throw new BadRequestException('One or more selected tags are invalid');
    }

    throw error;
  }
}

function hasReviewableChanges(
  current: ReviewableSnippetContent,
  changes: Partial<ReviewableSnippetContent>,
) {
  return (['code', 'language', 'description'] as const).some(
    (field) =>
      changes[field] !== undefined && changes[field] !== current[field],
  );
}
