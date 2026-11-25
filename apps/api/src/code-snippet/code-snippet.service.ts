import {
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DELETABLE_SNIPPET_STATUSES,
  MAX_ACTIVE_MENTOR_CLAIMS,
} from './code-snippet.constants';
import {
  claimedSnippetInclude,
  snippetTagsInclude,
} from './code-snippet.select';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetUserCodeSnippetsQueryDto } from './dto/get-user-snippets-query.dto';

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
        include: snippetTagsInclude,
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

  private async assertApprovedMentor(
    tx: Prisma.TransactionClient,
    mentorId: string,
  ) {
    const profile = await tx.mentorProfile.findUnique({
      where: { userId: mentorId },
      select: { approvalStatus: true },
    });

    if (!profile) {
      throw new ForbiddenException(
        'Submit your mentor application before claiming snippets',
      );
    }

    if (profile.approvalStatus === MentorApprovalStatus.REJECTED) {
      throw new ForbiddenException(
        'Your mentor application was rejected and you cannot claim snippets',
      );
    }

    if (profile.approvalStatus !== MentorApprovalStatus.APPROVED) {
      throw new ForbiddenException(
        'Your mentor application must be approved before claiming snippets',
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
