import { Prisma, PrismaService, SnippetStatus, TagSource } from '@app/prisma';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
        include: {
          tags: {
            select: {
              source: true,
              tag: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      });

      return {
        message: 'Code snippet created successfully',
        data: {
          ...snippet,
          tags: snippet.tags.map(({ tag, source }) => ({ ...tag, source })),
        },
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
    const snippet = await this.prisma.codeSnippet.findFirst({
      where: {
        id: snippetId,
        authorId: userId,
      },
    });

    if (!snippet) {
      throw new NotFoundException(
        'Snippet not found or you are not allowed to delete it',
      );
    }

    await this.prisma.codeSnippet.delete({
      where: {
        id: snippetId,
      },
    });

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
        include: {
          tags: {
            select: {
              source: true,
              tag: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
        },
      }),
      this.prisma.codeSnippet.count({ where }),
    ]);

    console.log(process.memoryUsage)

    return {
      data: codeSnippets.map((snippet) => {
        return {
          ...snippet,
          tags: snippet.tags.map(({ tag, source }) => ({ ...tag, source })),
        };
      }),
      meta: {
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      },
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
