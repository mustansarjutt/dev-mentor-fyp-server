import { Prisma, PrismaService } from '@app/prisma';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTagDto, ListTagsDto, UpdateTagDto } from './dto';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async createTag({ name }: CreateTagDto) {
    try {
      const tag = await this.prisma.tag.create({
        data: {
          name,
          slug: name.replace(/ /g, '-'),
        },
      });

      return {
        message: 'Tag created successfully',
        data: tag,
      };
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async getTags({ page, limit, search }: ListTagsDto) {
    const skip = (page - 1) * limit;
    const where: Prisma.TagWhereInput = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [tags, count] = await this.prisma.$transaction([
      this.prisma.tag.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
      }),
      this.prisma.tag.count({ where }),
    ]);

    return {
      data: tags,
      meta: {
        page,
        limit,
        total: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  async getTag(id: string) {
    const tag = await this.prisma.tag.findUnique({ where: { id } });
    if (!tag) throw new NotFoundException('Tag not found');

    return {
      data: tag,
    };
  }

  async updateTag(id: string, { name }: UpdateTagDto) {
    try {
      const tag = await this.prisma.tag.update({
        where: { id },
        data: { name, slug: name.replace(/ /g, '-') },
      });

      return { message: 'Tag updated successfully', tag };
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async deleteTag(id: string) {
    try {
      const snippetsWithTag = await this.prisma.snippetTag.findMany({
        where: {
          tagId: id,
        },
      });

      if (snippetsWithTag.length > 0) {
        throw new ForbiddenException(
          'Tag cannot be delete as it is in used by snippets',
        );
      }

      await this.prisma.tag.delete({ where: { id } });

      return { message: 'Tag deleted successfully' };
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  private handleWriteError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictException(
          'A tag with this name or slug already exists',
        );
      }
      if (error.code === 'P2025') {
        throw new NotFoundException('Tag not found');
      }
      if (error.code === 'P2003') {
        throw new ConflictException(
          'Cannot delete a tag that is used by snippets',
        );
      }
    }

    throw error;
  }
}
