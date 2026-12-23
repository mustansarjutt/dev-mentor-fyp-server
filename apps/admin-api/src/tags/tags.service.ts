import { paginationArgs, paginationMeta } from '@app/common';
import { Prisma, PrismaService } from '@app/prisma';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTagDto } from './dto/create-tag.dto';
import { ListTagsDto } from './dto/list-tags.dto';
import { UpdateTagDto } from './dto/update-tag.dto';

const TAG_IN_USE_MESSAGE =
  'Tag cannot be deleted as it is in use by snippets or articles';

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

  async getTags(query: ListTagsDto) {
    const { search } = query;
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
        ...paginationArgs(query),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.tag.count({ where }),
    ]);

    return {
      data: tags,
      meta: paginationMeta(count, query),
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
      const [snippetUses, articleUses] = await Promise.all([
        this.prisma.snippetTag.count({ where: { tagId: id } }),
        this.prisma.articleTag.count({ where: { tagId: id } }),
      ]);

      if (snippetUses > 0 || articleUses > 0) {
        throw new ConflictException(TAG_IN_USE_MESSAGE);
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
        throw new ConflictException(TAG_IN_USE_MESSAGE);
      }
    }

    throw error;
  }
}
