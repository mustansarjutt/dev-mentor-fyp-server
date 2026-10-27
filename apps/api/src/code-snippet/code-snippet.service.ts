import { Prisma, PrismaService, SnippetStatus, TagSource } from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';

@Injectable()
export class CodeSnippetService {
  constructor(private readonly prisma: PrismaService) {}

  async createCodeSnippet(userId: string, dto: CreateCodeSnippetDto) {
    const tags = this.normalizeTags(dto.tags);
    const data: Prisma.CodeSnippetUncheckedCreateInput = {
      authorId: userId,
      title: dto.title,
      language: dto.language,
      code: dto.code,
      description: dto.description,
      status: SnippetStatus.PENDING_AI,
      submittedAt: new Date(),
      tags: {
        create: tags.map(({ name, slug }) => ({
          source: TagSource.USER,
          tag: {
            connectOrCreate: {
              where: { slug },
              create: { name, slug },
            },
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
        snippet: {
          ...snippet,
          tags: snippet.tags.map(({ tag, source }) => ({ ...tag, source })),
        },
      };
    } catch (error) {
      if (
        tags.length > 0 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Could not resolve snippet tags. Please try again',
        );
      }
      throw error;
    }
  }

  private normalizeTags(input: unknown): { name: string; slug: string }[] {
    if (input === undefined || input === null || input === '') return [];
    if (!Array.isArray(input) || input.length > 5) {
      throw new BadRequestException(
        'Tags must be an array of at most 5 strings',
      );
    }

    const tags = new Map<string, { name: string; slug: string }>();
    for (const value of input as unknown[]) {
      if (typeof value !== 'string') {
        throw new BadRequestException('Each tag must be a string');
      }

      const name = value.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!name || Array.from(name).length > 40) {
        throw new BadRequestException(
          'Each tag must contain 1 to 40 characters',
        );
      }

      const slug = name.replace(/ /g, '-');
      if (!tags.has(slug)) tags.set(slug, { name, slug });
    }

    return [...tags.values()];
  }
}
