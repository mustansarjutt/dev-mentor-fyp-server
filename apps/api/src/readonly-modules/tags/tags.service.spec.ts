import 'reflect-metadata';
import { Prisma, PrismaService } from '@app/prisma';
import { RedisService } from '@app/redis';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { GetTagsQueryDto } from './dto';
import { TagsController } from './tags.controller';
import {
  DEFAULT_SEARCH_LIMIT,
  TAGS_CACHE_KEY,
  TAGS_CACHE_TTL_SECONDS,
  TagItem,
  TagsService,
} from './tags.service';

describe('TagsModule (readonly)', () => {
  const sampleTags: TagItem[] = [
    { id: '1', name: 'async/await', slug: 'async/await' },
    { id: '2', name: 'c', slug: 'c' },
    { id: '3', name: 'c#', slug: 'c#' },
    { id: '4', name: 'c++', slug: 'c++' },
    { id: '5', name: 'data structures', slug: 'data-structures' },
    { id: '6', name: 'java', slug: 'java' },
    { id: '7', name: 'javascript', slug: 'javascript' },
    { id: '8', name: 'react', slug: 'react' },
    { id: '9', name: 'rxjava', slug: 'rxjava' },
    { id: '10', name: 'typescript', slug: 'typescript' },
  ];

  const prisma = {
    tag: {
      findMany: jest.fn<Promise<TagItem[]>, [Prisma.TagFindManyArgs]>(),
    },
  };

  const redis = {
    get: jest.fn<Promise<string | null>, [string]>(),
    set: jest.fn<Promise<void>, [string, string, number?]>(),
    del: jest.fn<Promise<number>, [string]>(),
  };

  let service: TagsService;
  let controller: TagsController;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tag.findMany.mockResolvedValue(sampleTags);
    redis.get.mockResolvedValue(null);
    redis.set.mockResolvedValue(undefined);
    redis.del.mockResolvedValue(1);

    service = new TagsService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
    );
    controller = new TagsController(service);
  });

  describe('GetTagsQueryDto validation', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    function transform(query: Record<string, unknown>) {
      return pipe.transform(query, {
        type: 'query',
        metatype: GetTagsQueryDto,
      }) as Promise<GetTagsQueryDto>;
    }

    it('normalizes search and parses limit', async () => {
      const dto = await transform({
        search: '  Data   Structures ',
        limit: '15',
      });
      expect(dto).toEqual({
        search: 'data structures',
        limit: 15,
      });
    });

    it('accepts empty query parameters', async () => {
      const dto = await transform({});
      expect(dto).toEqual({});
    });

    it.each([
      { limit: '0' },
      { limit: '-5' },
      { limit: '501' },
      { limit: 'abc' },
      { limit: '' },
      { limit: '1.5' },
      { search: 'a'.repeat(41) },
      { search: ['react', 'java'] },
      { unknown: 'field' },
    ])('rejects invalid query (%p)', async (query) => {
      await expect(transform(query)).rejects.toThrow(BadRequestException);
    });
  });

  describe('TagsService & TagsController', () => {
    it('fetches from database on cache miss and populates Redis cache', async () => {
      const result = await controller.getTags({});

      expect(redis.get).toHaveBeenCalledWith(TAGS_CACHE_KEY);
      expect(prisma.tag.findMany).toHaveBeenCalledWith({
        select: { id: true, name: true, slug: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      expect(redis.set).toHaveBeenCalledWith(
        TAGS_CACHE_KEY,
        JSON.stringify(sampleTags),
        TAGS_CACHE_TTL_SECONDS,
      );
      expect(result).toEqual({ data: sampleTags });
    });

    it('serves directly from Redis cache on cache hit without querying Prisma', async () => {
      redis.get.mockResolvedValue(JSON.stringify(sampleTags));

      const result = await controller.getTags({});

      expect(redis.get).toHaveBeenCalledWith(TAGS_CACHE_KEY);
      expect(prisma.tag.findMany).not.toHaveBeenCalled();
      expect(redis.set).not.toHaveBeenCalled();
      expect(result).toEqual({ data: sampleTags });
    });

    it('ranks exact matches first, then prefix matches, then substring matches', async () => {
      redis.get.mockResolvedValue(JSON.stringify(sampleTags));

      const result = await controller.getTags({ search: 'java' });

      expect(result.data.map((t) => t.name)).toEqual([
        'java',
        'javascript',
        'rxjava',
      ]);
    });

    it('matches by slug when user types hyphenated query or spaces', async () => {
      redis.get.mockResolvedValue(JSON.stringify(sampleTags));

      const bySpace = await controller.getTags({ search: 'data struct' });
      const bySlug = await controller.getTags({ search: 'data-struct' });

      expect(bySpace.data.map((t) => t.slug)).toEqual(['data-structures']);
      expect(bySlug.data.map((t) => t.slug)).toEqual(['data-structures']);
    });

    it('applies limit when searching or when listing without search', async () => {
      redis.get.mockResolvedValue(JSON.stringify(sampleTags));

      const limitedAll = await controller.getTags({ limit: 3 });
      expect(limitedAll.data).toHaveLength(3);

      const limitedSearch = await controller.getTags({ search: 'c', limit: 2 });
      expect(limitedSearch.data.map((t) => t.name)).toEqual(['c', 'c#']);
    });

    it('caps search results at DEFAULT_SEARCH_LIMIT when limit is omitted', async () => {
      const manyTags: TagItem[] = Array.from({ length: 40 }, (_, i) => ({
        id: `${i + 1}`,
        name: `tag-${i + 1}`,
        slug: `tag-${i + 1}`,
      }));
      redis.get.mockResolvedValue(JSON.stringify(manyTags));

      const result = await controller.getTags({ search: 'tag' });
      expect(result.data).toHaveLength(DEFAULT_SEARCH_LIMIT);
    });

    it('falls back to Prisma gracefully if Redis throws an error', async () => {
      redis.get.mockRejectedValue(new Error('Redis connection lost'));
      redis.set.mockRejectedValue(new Error('Redis connection lost'));

      const result = await controller.getTags({ search: 'react' });

      expect(prisma.tag.findMany).toHaveBeenCalledTimes(1);
      expect(result.data.map((t) => t.name)).toEqual(['react']);
    });

    it('invalidates the Redis cache key', async () => {
      await service.invalidateCache();
      expect(redis.del).toHaveBeenCalledWith(TAGS_CACHE_KEY);
    });
  });
});
