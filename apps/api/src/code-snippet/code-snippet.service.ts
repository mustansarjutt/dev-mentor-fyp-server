import { paginationArgs, paginationMeta } from '@app/common';
import {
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
import type { AuthUser } from '../auth/auth.types';
import { AUTHOR_MUTABLE_SNIPPET_STATUSES } from './code-snippet.constants';
import {
  snippetDetailInclude,
  snippetTagsInclude,
  userSnippetListInclude,
} from './code-snippet.select';
import { findSnippetStateOrThrow, formatSnippet } from './code-snippet.utils';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';
import { GetMyCodeSnippetsQueryDto } from './dto/get-my-code-snippets-query.dto';
import { UpdateCodeSnippetDto } from './dto/update-code-snippet.dto';
import { SnippetReviewService } from './snippet-review.service';

const INVALID_TAG_ERROR_CODES = ['P2003', 'P2018', 'P2025'];

@Injectable()
export class CodeSnippetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly snippetReviewService: SnippetReviewService,
  ) {}

  async createCodeSnippet(userId: string, dto: CreateCodeSnippetDto) {
    const data: Prisma.CodeSnippetUncheckedCreateInput = {
      authorId: userId,
      title: dto.title,
      language: dto.language,
      code: dto.code,
      description: dto.description,
      status: dto.saveAsDraft ? SnippetStatus.DRAFT : SnippetStatus.PENDING_AI,
      submittedAt: dto.saveAsDraft ? null : new Date(),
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
        message: dto.saveAsDraft
          ? 'Code snippet saved as draft'
          : 'Code snippet created successfully',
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
      const snippet = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.codeSnippet.updateMany({
          where: {
            id: snippetId,
            authorId: userId,
            status: { in: AUTHOR_MUTABLE_SNIPPET_STATUSES },
          },
          data: { ...fields, updatedAt: new Date() },
        });

        if (count === 0) {
          const { status } = await findSnippetStateOrThrow(tx, snippetId, {
            authorId: userId,
          });
          throw new ConflictException(
            this.lockedSnippetMessage('edit', status),
          );
        }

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

        return tx.codeSnippet.findUniqueOrThrow({
          where: { id: snippetId },
          include: userSnippetListInclude,
        });
      });

      return {
        message: 'Code snippet updated successfully',
        data: formatSnippet(snippet),
      };
    } catch (error) {
      this.handleTagWriteError(error, tagIds);
    }
  }

  async submitCodeSnippet(userId: string, snippetId: string) {
    const snippet = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.codeSnippet.updateMany({
        where: {
          id: snippetId,
          authorId: userId,
          status: SnippetStatus.DRAFT,
        },
        data: {
          status: SnippetStatus.PENDING_AI,
          submittedAt: new Date(),
        },
      });

      if (count === 0) {
        await findSnippetStateOrThrow(tx, snippetId, { authorId: userId });
        throw new ConflictException(
          'Only draft code snippets can be submitted',
        );
      }

      return tx.codeSnippet.findUniqueOrThrow({
        where: { id: snippetId },
        include: userSnippetListInclude,
      });
    });

    return {
      message: 'Code snippet submitted successfully',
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
