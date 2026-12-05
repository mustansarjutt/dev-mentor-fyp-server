import {
  CommentSeverity,
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
  UserRole,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import {
  DELETABLE_SNIPPET_STATUSES,
  MAX_ACTIVE_MENTOR_CLAIMS,
} from './code-snippet.constants';
import {
  claimedSnippetInclude,
  claimedSnippetListInclude,
  mentorSnippetInclude,
  snippetDetailInclude,
  snippetReviewInclude,
  snippetTagsInclude,
  userSnippetListInclude,
} from './code-snippet.select';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetClaimedSnippetsQueryDto } from './dto/get-claimed-snippets-query.dto';
import { GetMentorSnippetsQueryDto } from './dto/get-mentor-snippets-query.dto';
import { GetUserCodeSnippetsQueryDto } from './dto/get-user-snippets-query.dto';
import {
  ReviewInlineCommentDto,
  SubmitSnippetReviewDto,
} from './dto/submit-snippet-review.dto';

@Injectable()
export class CodeSnippetService {
  constructor(private readonly prisma: PrismaService) {}

  async createCodeSnippet(userId: string, dto: CreateCodeSnippetDto) {
    await this.assertValidTagIds(dto.tagIds);

    const data: Prisma.CodeSnippetUncheckedCreateInput = {
      authorId: userId,
      title: dto.title,
      language: dto.language,
      code: dto.code,
      description: dto.description,
      status: SnippetStatus.PENDING_AI,
      submittedAt: new Date(),
      tags: {
        create: dto.tagIds.map((tagId) => ({
          source: TagSource.USER,
          tag: {
            connect: { id: tagId },
          },
        })),
      },
    };

    try {
      const snippet = await this.prisma.codeSnippet.create({
        data,
        include: snippetTagsInclude,
      });

      return {
        message: 'Code snippet created successfully',
        data: this.formatSnippet(snippet),
      };
    } catch (error) {
      if (
        dto.tagIds.length > 0 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2025' || error.code === 'P2018')
      ) {
        throw new BadRequestException(
          'One or more selected tags no longer exist. Please select tags again',
        );
      }
      throw error;
    }
  }

  async deleteCodeSnippet(userId: string, snippetId: string) {
    const { count } = await this.prisma.codeSnippet.deleteMany({
      where: {
        id: snippetId,
        authorId: userId,
        status: { in: DELETABLE_SNIPPET_STATUSES },
      },
    });

    if (count === 0) {
      const existing = await this.prisma.codeSnippet.findFirst({
        where: {
          id: snippetId,
          authorId: userId,
        },
        select: { status: true },
      });

      if (!existing) {
        throw new NotFoundException(
          'Snippet not found or you are not allowed to delete it',
        );
      }

      const message =
        existing.status === SnippetStatus.UNDER_REVIEW
          ? 'Cannot delete a snippet while it is under review'
          : existing.status === SnippetStatus.COMPLETED
            ? 'Cannot delete a completed snippet'
            : 'Snippet cannot be deleted in its current status';

      throw new ConflictException(message);
    }

    return {
      message: 'Code snippet deleted successfully',
    };
  }

  async getUserCodeSnippets(
    userId: string,
    { page = 1, limit = 10 }: GetUserCodeSnippetsQueryDto,
  ) {
    const skip = (page - 1) * limit;

    const where: Prisma.CodeSnippetWhereInput = {
      authorId: userId,
    };

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        include: userSnippetListInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => this.formatSnippet(snippet)),
      meta: {
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  async claimSnippet(mentorId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      await this.assertApprovedMentor(tx, mentorId);

      const activeClaims = await tx.codeSnippet.count({
        where: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
      });

      if (activeClaims >= MAX_ACTIVE_MENTOR_CLAIMS) {
        throw new ConflictException(
          `You can only have up to ${MAX_ACTIVE_MENTOR_CLAIMS} active snippets under review at a time`,
        );
      }

      const { count } = await tx.codeSnippet.updateMany({
        where: {
          id: snippetId,
          status: SnippetStatus.AWAITING_MENTOR,
          assignedMentorId: null,
          authorId: { not: mentorId },
        },
        data: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
          claimedAt: new Date(),
        },
      });

      if (count === 0) {
        const existing = await tx.codeSnippet.findUnique({
          where: { id: snippetId },
          select: { status: true, authorId: true, assignedMentorId: true },
        });

        if (!existing) {
          throw new NotFoundException('Code snippet not found');
        }

        if (existing.authorId === mentorId) {
          throw new ForbiddenException(
            'You cannot claim your own code snippet',
          );
        }

        if (existing.status === SnippetStatus.UNDER_REVIEW) {
          throw new ConflictException(
            existing.assignedMentorId === mentorId
              ? 'You have already claimed this code snippet'
              : 'Code snippet is already claimed by another mentor',
          );
        }

        throw new ConflictException(
          'Code snippet is not available for mentor review',
        );
      }

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
    });

    return {
      message: 'Code snippet claimed successfully',
      data: this.formatSnippet(snippet),
    };
  }

  async unclaimSnippet(mentorId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.codeSnippet.updateMany({
        where: {
          id: snippetId,
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
        data: {
          assignedMentorId: null,
          status: SnippetStatus.AWAITING_MENTOR,
          claimedAt: null,
        },
      });

      if (count === 0) {
        const existing = await tx.codeSnippet.findUnique({
          where: { id: snippetId },
          select: { status: true, assignedMentorId: true },
        });

        if (!existing) {
          throw new NotFoundException('Code snippet not found');
        }

        if (
          existing.assignedMentorId !== null &&
          existing.assignedMentorId !== mentorId
        ) {
          throw new ForbiddenException(
            'You can only unclaim a code snippet assigned to you',
          );
        }

        if (existing.status === SnippetStatus.COMPLETED) {
          throw new ConflictException(
            'Cannot unclaim a completed code snippet',
          );
        }

        throw new ConflictException(
          'Code snippet is not currently under review',
        );
      }

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
    });

    return {
      message: 'Code snippet unclaimed successfully',
      data: this.formatSnippet(snippet),
    };
  }

  async submitSnippetReview(
    mentorId: string,
    snippetId: string,
    dto: SubmitSnippetReviewDto,
  ) {
    const inlineComments = dto.inlineComments ?? [];

    try {
      const review = await this.prisma.$transaction(async (tx) => {
        await this.assertApprovedMentor(tx, mentorId, {
          before: 'submitting reviews',
          cannot: 'submit reviews',
        });

        const existing = await tx.codeSnippet.findUnique({
          where: { id: snippetId },
          select: {
            code: true,
            status: true,
            authorId: true,
            assignedMentorId: true,
          },
        });

        if (!existing) {
          throw new NotFoundException('Code snippet not found');
        }

        if (existing.authorId === mentorId) {
          throw new ForbiddenException(
            'You cannot review your own code snippet',
          );
        }

        if (
          existing.assignedMentorId !== null &&
          existing.assignedMentorId !== mentorId
        ) {
          throw new ForbiddenException(
            'You can only submit a review for a code snippet assigned to you',
          );
        }

        if (existing.status === SnippetStatus.COMPLETED) {
          throw new ConflictException(
            'A review has already been submitted for this code snippet',
          );
        }

        if (
          existing.status !== SnippetStatus.UNDER_REVIEW ||
          existing.assignedMentorId !== mentorId
        ) {
          throw new ConflictException(
            'Code snippet must be claimed and under review before submitting a review',
          );
        }

        this.assertValidInlineCommentLines(existing.code, inlineComments);

        const completedAt = new Date();
        const { count } = await tx.codeSnippet.updateMany({
          where: {
            id: snippetId,
            assignedMentorId: mentorId,
            status: SnippetStatus.UNDER_REVIEW,
          },
          data: {
            status: SnippetStatus.COMPLETED,
            completedAt,
          },
        });

        if (count === 0) {
          throw new ConflictException(
            'Code snippet is no longer under review by you',
          );
        }

        return tx.snippetReview.create({
          data: {
            snippetId,
            mentorId,
            verdict: dto.verdict,
            summary: dto.summary,
            strengths: dto.strengths ?? null,
            improvements: dto.improvements ?? null,
            refactoredCode: dto.refactoredCode ?? null,
            inlineComments: {
              create: inlineComments.map((comment) => ({
                startLine: comment.startLine,
                endLine: comment.endLine,
                severity: comment.severity ?? CommentSeverity.SUGGESTION,
                body: comment.body,
                suggestedCode: comment.suggestedCode ?? null,
              })),
            },
          },
          include: snippetReviewInclude,
        });
      });

      return {
        message: 'Code snippet review submitted successfully',
        data: review,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A review has already been submitted for this code snippet',
        );
      }
      throw error;
    }
  }

  async getMentorSnippets(
    mentorId: string,
    { page = 1, limit = 10, language, tagId }: GetMentorSnippetsQueryDto,
  ) {
    await this.assertApprovedMentor(this.prisma, mentorId, {
      before: 'viewing the review queue',
      cannot: 'view the review queue',
    });

    const skip = (page - 1) * limit;

    const where: Prisma.CodeSnippetWhereInput = {
      status: SnippetStatus.AWAITING_MENTOR,
      assignedMentorId: null,
      authorId: { not: mentorId },
      ...(language ? { language } : {}),
      ...(tagId ? { tags: { some: { tagId } } } : {}),
    };

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ submittedAt: 'asc' }, { createdAt: 'asc' }],
        include: mentorSnippetInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => this.formatSnippet(snippet)),
      meta: {
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  async getClaimedSnippets(
    mentorId: string,
    { page = 1, limit = 10, status }: GetClaimedSnippetsQueryDto,
  ) {
    const skip = (page - 1) * limit;

    const where: Prisma.CodeSnippetWhereInput = {
      assignedMentorId: mentorId,
    };

    if (status) {
      where.status = status;
    } else {
      where.status = {
        in: [SnippetStatus.COMPLETED, SnippetStatus.UNDER_REVIEW],
      };
    }

    const [codeSnippets, count] = await Promise.all([
      this.prisma.codeSnippet.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ claimedAt: 'desc' }, { updatedAt: 'desc' }],
        include: claimedSnippetListInclude,
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    return {
      data: codeSnippets.map((snippet) => this.formatSnippet(snippet)),
      meta: {
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  async getCodeSnippetById(user: AuthUser, snippetId: string) {
    if (user.role === UserRole.JUNIOR_DEVELOPER) {
      const snippet = await this.prisma.codeSnippet.findFirst({
        where: {
          id: snippetId,
          authorId: user.id,
        },
        include: snippetDetailInclude,
      });

      if (!snippet) {
        throw new NotFoundException('Code snippet not found');
      }

      return {
        data: this.formatSnippet(snippet),
      };
    }

    const snippet = await this.prisma.codeSnippet.findUnique({
      where: { id: snippetId },
      include: snippetDetailInclude,
    });

    if (snippet && snippet.assignedMentorId === user.id) {
      return {
        data: this.formatSnippet(snippet),
      };
    }

    await this.assertApprovedMentor(this.prisma, user.id, {
      before: 'viewing queued snippets',
      cannot: 'view queued snippets',
    });

    if (!snippet) {
      throw new NotFoundException('Code snippet not found');
    }

    const isQueuedForReview =
      snippet.status === SnippetStatus.AWAITING_MENTOR &&
      snippet.assignedMentorId === null;

    if (!isQueuedForReview && snippet.authorId !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to view this code snippet',
      );
    }

    return {
      data: this.formatSnippet(snippet),
    };
  }

  private async assertApprovedMentor(
    client: Pick<Prisma.TransactionClient, 'mentorProfile'>,
    mentorId: string,
    action: {
      before: string;
      cannot: string;
    } = {
      before: 'claiming snippets',
      cannot: 'claim snippets',
    },
  ) {
    const profile = await client.mentorProfile.findUnique({
      where: { userId: mentorId },
      select: { approvalStatus: true },
    });

    if (!profile) {
      throw new ForbiddenException(
        `Submit your mentor application before ${action.before}`,
      );
    }

    if (profile.approvalStatus === MentorApprovalStatus.REJECTED) {
      throw new ForbiddenException(
        `Your mentor application was rejected and you cannot ${action.cannot}`,
      );
    }

    if (profile.approvalStatus !== MentorApprovalStatus.APPROVED) {
      throw new ForbiddenException(
        `Your mentor application must be approved before ${action.before}`,
      );
    }
  }

  private formatSnippet<
    T extends {
      tags: {
        source: TagSource;
        tag: { id: string; name: string; slug: string };
      }[];
    },
  >(snippet: T) {
    return {
      ...snippet,
      tags: snippet.tags.map(({ tag, source }) => ({ ...tag, source })),
    };
  }

  private assertValidInlineCommentLines(
    code: string,
    inlineComments: Pick<ReviewInlineCommentDto, 'startLine' | 'endLine'>[],
  ) {
    if (inlineComments.length === 0) return;

    const totalLines = code.split(/\r?\n/).length;

    for (const comment of inlineComments) {
      if (
        !Number.isInteger(comment.startLine) ||
        !Number.isInteger(comment.endLine) ||
        comment.startLine < 1 ||
        comment.endLine < comment.startLine
      ) {
        throw new BadRequestException(
          `Invalid inline comment line range (${comment.startLine}-${comment.endLine})`,
        );
      }

      if (comment.endLine > totalLines) {
        throw new BadRequestException(
          `Inline comment line range (${comment.startLine}-${comment.endLine}) exceeds snippet line count (${totalLines})`,
        );
      }
    }
  }

  private async assertValidTagIds(tagIds: string[]) {
    if (tagIds.length === 0) return;

    const tags = await this.prisma.tag.findMany({
      where: { id: { in: tagIds } },
      select: { id: true },
    });

    if (tags.length !== tagIds.length) {
      throw new BadRequestException('One or more selected tags are invalid');
    }
  }
}
