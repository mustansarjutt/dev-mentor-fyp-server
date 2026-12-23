import { CloudinaryFolder, CloudinaryService } from '@app/cloudinary';
import { paginationArgs, paginationMeta } from '@app/common';
import { ArticleStatus, Prisma, PrismaService } from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ARTICLE_IMAGE_MAX_WIDTH_PX,
  ARTICLE_NOT_FOUND_MESSAGE,
  ARTICLE_SLUG_MAX_ATTEMPTS,
  DELETABLE_ARTICLE_STATUSES,
  PUBLISHABLE_ARTICLE_STATUSES,
} from './articles.constants';
import { articleDetailSelect, articleListSelect } from './articles.select';
import {
  emptyFeedbackStats,
  estimateReadingTime,
  formatArticle,
  getFeedbackStatsByArticle,
  slugify,
  withSlugSuffix,
  type ArticleWithTags,
} from './articles.utils';
import { CreateArticleDto } from './dto/create-article.dto';
import { ListArticlesQueryDto } from './dto/list-articles-query.dto';
import { UpdateArticleDto } from './dto/update-article.dto';

type ArticleCreateData = Omit<Prisma.ArticleUncheckedCreateInput, 'slug'>;

@Injectable()
export class ArticlesService {
  private readonly logger = new Logger(ArticlesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async createArticle(adminId: string, dto: CreateArticleDto) {
    const { slug, tagIds = [], ...fields } = dto;
    const data: ArticleCreateData = {
      ...fields,
      readingTimeMinutes: estimateReadingTime(fields.content),
      authorId: adminId,
      tags: { create: tagIds.map((tagId) => ({ tagId })) },
    };

    try {
      const article = slug
        ? await this.prisma.article.create({
            data: { ...data, slug },
            select: articleDetailSelect,
          })
        : await this.createWithGeneratedSlug(data, slugify(fields.title));

      return {
        message: 'Article created as a draft',
        data: { ...formatArticle(article), stats: emptyFeedbackStats() },
      };
    } catch (error) {
      this.handleWriteError(error, tagIds);
    }
  }

  async getArticles(query: ListArticlesQueryDto) {
    const { status, search, tagId, featured } = query;
    const where: Prisma.ArticleWhereInput = {};

    if (status) where.status = status;
    if (tagId) where.tags = { some: { tagId } };
    if (featured !== undefined) where.isFeatured = featured;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { excerpt: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        ...paginationArgs(query),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: articleListSelect,
      }),
      this.prisma.article.count({ where }),
    ]);

    const stats = await getFeedbackStatsByArticle(
      this.prisma,
      articles.map(({ id }) => id),
    );

    return {
      data: articles.map((article) => ({
        ...formatArticle(article),
        stats: stats.get(article.id) ?? emptyFeedbackStats(),
      })),
      meta: paginationMeta(total, query),
    };
  }

  async getArticle(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      select: articleDetailSelect,
    });

    if (!article) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    return { data: await this.withStats(article) };
  }

  async updateArticle(id: string, dto: UpdateArticleDto) {
    const { tagIds, ...fields } = dto;
    const data: Prisma.ArticleUpdateInput = { ...fields };

    if (fields.content !== undefined) {
      data.readingTimeMinutes = estimateReadingTime(fields.content);
    }

    try {
      const article = await this.prisma.$transaction(async (tx) => {
        await tx.article.update({ where: { id }, data, select: { id: true } });

        if (tagIds) {
          await tx.articleTag.deleteMany({ where: { articleId: id } });
          await tx.articleTag.createMany({
            data: tagIds.map((tagId) => ({ articleId: id, tagId })),
          });
        }

        return tx.article.findUniqueOrThrow({
          where: { id },
          select: articleDetailSelect,
        });
      });

      return {
        message: 'Article updated successfully',
        data: await this.withStats(article),
      };
    } catch (error) {
      this.handleWriteError(error, tagIds);
    }
  }

  async publishArticle(id: string) {
    const current = await this.findStateOrThrow(id);

    if (!PUBLISHABLE_ARTICLE_STATUSES.includes(current.status)) {
      throw new ConflictException('Article is already published');
    }

    const article = await this.transition(id, current.status, {
      status: ArticleStatus.PUBLISHED,
      publishedAt: current.publishedAt ?? new Date(),
    });

    return {
      message: 'Article published',
      data: await this.withStats(article),
    };
  }

  async archiveArticle(id: string) {
    const current = await this.findStateOrThrow(id);

    if (current.status !== ArticleStatus.PUBLISHED) {
      throw new ConflictException('Only published articles can be archived');
    }

    const article = await this.transition(id, current.status, {
      status: ArticleStatus.ARCHIVED,
    });

    return { message: 'Article archived', data: await this.withStats(article) };
  }

  async deleteArticle(id: string) {
    let coverImagePublicId: string | null;

    try {
      ({ coverImagePublicId } = await this.prisma.article.delete({
        where: { id, status: { in: DELETABLE_ARTICLE_STATUSES } },
        select: { coverImagePublicId: true },
      }));
    } catch (error) {
      if (!isPrismaError(error, 'P2025')) throw error;
      await this.findStateOrThrow(id);
      throw new ConflictException('Archive the article before deleting it');
    }

    if (coverImagePublicId) await this.deleteImage(coverImagePublicId);

    return { message: 'Article deleted successfully' };
  }

  async updateCover(id: string, file: Express.Multer.File) {
    const current = await this.prisma.article.findUnique({
      where: { id },
      select: { coverImagePublicId: true },
    });

    if (!current) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    const uploaded = await this.uploadImage(file);

    const article = await this.prisma.article
      .update({
        where: { id },
        data: {
          coverImageUrl: uploaded.secure_url,
          coverImagePublicId: uploaded.public_id,
        },
        select: articleDetailSelect,
      })
      .catch(async (error: unknown) => {
        await this.deleteImage(uploaded.public_id);
        return this.handleWriteError(error);
      });

    if (current.coverImagePublicId) {
      await this.deleteImage(current.coverImagePublicId);
    }

    return {
      message: 'Cover image updated successfully',
      data: await this.withStats(article),
    };
  }

  async removeCover(id: string) {
    const current = await this.prisma.article.findUnique({
      where: { id },
      select: { coverImagePublicId: true },
    });

    if (!current) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    try {
      const article = await this.prisma.article.update({
        where: { id },
        data: { coverImageUrl: null, coverImagePublicId: null },
        select: articleDetailSelect,
      });

      if (current.coverImagePublicId) {
        await this.deleteImage(current.coverImagePublicId);
      }

      return {
        message: 'Cover image removed successfully',
        data: await this.withStats(article),
      };
    } catch (error) {
      this.handleWriteError(error);
    }
  }

  async uploadContentImage(file: Express.Multer.File) {
    const uploaded = await this.uploadImage(file);

    return {
      message: 'Image uploaded successfully',
      data: {
        url: uploaded.secure_url,
        width: uploaded.width,
        height: uploaded.height,
      },
    };
  }

  private async createWithGeneratedSlug(
    data: ArticleCreateData,
    baseSlug: string,
  ) {
    for (let attempt = 1; ; attempt++) {
      const slug = attempt === 1 ? baseSlug : withSlugSuffix(baseSlug);

      try {
        return await this.prisma.article.create({
          data: { ...data, slug },
          select: articleDetailSelect,
        });
      } catch (error) {
        if (
          attempt >= ARTICLE_SLUG_MAX_ATTEMPTS ||
          !isPrismaError(error, 'P2002')
        ) {
          throw error;
        }
      }
    }
  }

  private async findStateOrThrow(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      select: { status: true, publishedAt: true },
    });

    if (!article) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    return article;
  }

  private async transition(
    id: string,
    from: ArticleStatus,
    data: Prisma.ArticleUpdateInput,
  ) {
    try {
      return await this.prisma.article.update({
        where: { id, status: from },
        data,
        select: articleDetailSelect,
      });
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new ConflictException(
          'The article was changed by another request. Refresh and try again',
        );
      }
      throw error;
    }
  }

  private async withStats<T extends ArticleWithTags & { id: string }>(
    article: T,
  ) {
    const stats = await getFeedbackStatsByArticle(this.prisma, [article.id]);
    return {
      ...formatArticle(article),
      stats: stats.get(article.id) ?? emptyFeedbackStats(),
    };
  }

  private uploadImage(file: Express.Multer.File) {
    return this.cloudinary.upload(file.buffer, CloudinaryFolder.ARTICLES, {
      resource_type: 'image',
      transformation: [{ width: ARTICLE_IMAGE_MAX_WIDTH_PX, crop: 'limit' }],
    });
  }

  private async deleteImage(publicId: string) {
    try {
      if (!(await this.cloudinary.delete(publicId))) {
        this.logger.warn(`Cloudinary image ${publicId} was not deleted`);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to delete Cloudinary image ${publicId}: ${(error as Error).message}`,
      );
    }
  }

  private handleWriteError(error: unknown, tagIds?: string[]): never {
    if (isPrismaError(error, 'P2002')) {
      throw new ConflictException('An article with this slug already exists');
    }
    if (tagIds?.length && isPrismaError(error, 'P2003')) {
      throw new BadRequestException('One or more selected tags are invalid');
    }
    if (isPrismaError(error, 'P2025')) {
      throw new NotFoundException(ARTICLE_NOT_FOUND_MESSAGE);
    }

    throw error;
  }
}

function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
