import { PrismaService } from '@app/prisma';
import { RedisService } from '@app/redis';
import { Injectable, Logger } from '@nestjs/common';
import { GetTagsQueryDto } from './dto/get-tags-query.dto';

const TAGS_CACHE_KEY = 'tags:catalog';
const TAGS_CACHE_TTL_SECONDS = 300;

export interface TagItem {
  id: string;
  name: string;
  slug: string;
}

@Injectable()
export class TagsService {
  private readonly logger = new Logger(TagsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getTags(query: GetTagsQueryDto) {
    const { search, limit = 20 } = query;
    const tags = await this.getCatalog();

    if (!search) {
      const data = tags.slice(0, limit);
      return { data };
    }

    const slugSearch = search.replace(/ /g, '-');

    const exactMatches: TagItem[] = [];
    const prefixMatches: TagItem[] = [];
    const substringMatches: TagItem[] = [];

    for (const tag of tags) {
      const name = tag.name.toLowerCase();
      const slug = tag.slug.toLowerCase();

      if (name === search || slug === slugSearch) {
        exactMatches.push(tag);
      } else if (name.startsWith(search) || slug.startsWith(slugSearch)) {
        prefixMatches.push(tag);
      } else if (name.includes(search) || slug.includes(slugSearch)) {
        substringMatches.push(tag);
      }
    }

    const matched = [
      ...exactMatches,
      ...prefixMatches,
      ...substringMatches,
    ].slice(0, limit);

    return { data: matched };
  }

  async getCatalog(): Promise<TagItem[]> {
    if (this.redis) {
      try {
        const cached = await this.redis.get(TAGS_CACHE_KEY);
        if (cached) {
          return JSON.parse(cached) as TagItem[];
        }
      } catch (error) {
        this.logger.warn(
          'Failed to read tags catalog from Redis, falling back to database',
          error,
        );
      }
    }

    const tags = await this.prisma.tag.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });

    try {
      await this.redis.set(
        TAGS_CACHE_KEY,
        JSON.stringify(tags),
        TAGS_CACHE_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn('Failed to cache tags catalog in Redis', error);
    }

    return tags;
  }
}
