import { CloudinaryService, cloudinaryConfig } from '@app/cloudinary';
import {
  ArticleStatus,
  Prisma,
  PrismaService,
  databaseConfig,
} from '@app/prisma';
import { RedisService, redisConfig } from '@app/redis';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ADMIN_ACCESS_TOKEN_COOKIE } from '../src/admin/admin.constants';
import { adminAuthConfig } from '../src/admin/configs/admin-auth.config';
import { adminSeedConfig } from '../src/admin/configs/admin-seed.config';
import { AppModule } from '../src/app.module';
import { adminConfig } from '../src/config/admin.config';

type CreateCall = [{ data: { slug: string } }];

describe('Article routes (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const id = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
  const tagId = '905ed9d2-455b-4596-8512-dd6f916716fd';
  const feedbackId = 'c2a9d3f4-1b2c-4d3e-9f4a-5b6c7d8e9f01';
  const publishedAt = new Date('2026-12-10T08:00:00Z');
  const article = {
    id,
    slug: 'gpt-5-is-here',
    title: 'GPT-5 Is Here',
    excerpt: 'What developers need to know',
    status: ArticleStatus.DRAFT,
    isFeatured: false,
    readingTimeMinutes: 1,
    coverImageUrl: null,
    sourceName: null,
    publishedAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    author: {
      id: 'admin-1',
      firstName: 'Ada',
      lastName: 'Admin',
      avatarUrl: null,
    },
    tags: [{ tag: { id: tagId, name: 'ai', slug: 'ai' } }],
    content: '# GPT-5\n\nBody',
    sourceUrl: null,
  };
  const formatted = {
    ...(JSON.parse(JSON.stringify(article)) as Record<string, unknown>),
    tags: [{ id: tagId, name: 'ai', slug: 'ai' }],
  };
  const noStats = { helpfulCount: 0, notHelpfulCount: 0, total: 0 };
  const feedback = {
    id: feedbackId,
    helpful: false,
    comment: 'Missing benchmarks',
    createdAt: new Date('2026-12-11T00:00:00Z'),
    updatedAt: new Date('2026-12-11T00:00:00Z'),
    user: {
      id: 'user-1',
      firstName: 'Jane',
      lastName: 'Dev',
      avatarUrl: null,
      role: 'JUNIOR_DEVELOPER',
    },
  };
  const validBody = {
    title: 'GPT-5 Is Here',
    excerpt: 'What developers need to know',
    content: '# GPT-5\n\nBody',
  };
  const prisma = {
    admin: { findUnique: jest.fn() },
    article: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    articleTag: { deleteMany: jest.fn(), createMany: jest.fn() },
    articleFeedback: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const redis = { exists: jest.fn() };
  const cloudinary = { upload: jest.fn(), delete: jest.fn() };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  const routes = [
    ['post', '/article'],
    ['post', '/article/images'],
    ['get', '/article'],
    ['get', `/article/${id}`],
    ['patch', `/article/${id}`],
    ['post', `/article/${id}/publish`],
    ['post', `/article/${id}/archive`],
    ['delete', `/article/${id}`],
    ['put', `/article/${id}/cover`],
    ['delete', `/article/${id}/cover`],
    ['get', `/article/${id}/feedback`],
    ['delete', `/article/${id}/feedback/${feedbackId}`],
  ] as const;

  function databaseError(code: string) {
    return new Prisma.PrismaClientKnownRequestError('Database constraint', {
      code,
      clientVersion: 'test',
    });
  }

  function allQueries() {
    return [
      ...Object.values(prisma.article),
      ...Object.values(prisma.articleTag),
      ...Object.values(prisma.articleFeedback),
    ];
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(RedisService)
      .useValue(redis)
      .overrideProvider(CloudinaryService)
      .useValue(cloudinary)
      .overrideProvider(databaseConfig.KEY)
      .useValue({})
      .overrideProvider(redisConfig.KEY)
      .useValue({})
      .overrideProvider(cloudinaryConfig.KEY)
      .useValue({ cloudName: 'test', apiKey: 'test', apiSecret: 'test' })
      .overrideProvider(adminConfig.KEY)
      .useValue({ port: 0, isProduction: false, corsOrigins: [] })
      .overrideProvider(adminAuthConfig.KEY)
      .useValue({
        jwtSecret: 'test-admin-secret-'.repeat(3),
        jwtExpiresInSeconds: 900,
      })
      .overrideProvider(adminSeedConfig.KEY)
      .useValue({ credentials: null })
      .compile();

    app = moduleRef.createNestApplication();
    app.useLogger(false);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    const token = moduleRef.get(JwtService).sign({
      sub: 'admin-1',
      email: 'admin@example.com',
      jti: 'article-session',
    });
    cookie = `${ADMIN_ACCESS_TOKEN_COOKIE}=${token}`;
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.admin.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'admin@example.com',
    });
    redis.exists.mockResolvedValue(false);
    prisma.article.create.mockResolvedValue(article);
    prisma.article.findMany.mockResolvedValue([article]);
    prisma.article.count.mockResolvedValue(1);
    prisma.article.findUnique.mockResolvedValue(article);
    prisma.article.findUniqueOrThrow.mockResolvedValue(article);
    prisma.article.update.mockResolvedValue(article);
    prisma.article.delete.mockResolvedValue({ coverImagePublicId: null });
    prisma.articleTag.deleteMany.mockResolvedValue({ count: 1 });
    prisma.articleTag.createMany.mockResolvedValue({ count: 1 });
    prisma.articleFeedback.groupBy.mockResolvedValue([]);
    prisma.articleFeedback.findMany.mockResolvedValue([feedback]);
    prisma.articleFeedback.count.mockResolvedValue(1);
    prisma.articleFeedback.deleteMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => unknown) => callback(prisma),
    );
    cloudinary.upload.mockResolvedValue({
      secure_url: 'https://images.example/articles/new.png',
      public_id: 'dev-mentor/articles/new',
      width: 1200,
      height: 630,
    });
    cloudinary.delete.mockResolvedValue(true);
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(routes)(
    'requires an admin cookie for %s %s',
    async (method, path) => {
      await request(app.getHttpServer())[method](path).expect(401);
      for (const query of allQueries()) {
        expect(query).not.toHaveBeenCalled();
      }
      expect(cloudinary.upload).not.toHaveBeenCalled();
    },
  );

  describe('POST /article', () => {
    it('creates a draft with a generated slug, reading time, author and tags', async () => {
      const content = 'word '.repeat(250);
      const response = await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send({
          title: '  GPT-5 Is Here!  ',
          excerpt: ' What developers need to know ',
          content,
          tagIds: [tagId],
          sourceName: '   ',
          sourceUrl: 'https://openai.com/blog',
          isFeatured: 'true',
        })
        .expect(201);

      expect(prisma.article.create).toHaveBeenCalledWith({
        data: {
          title: 'GPT-5 Is Here!',
          excerpt: 'What developers need to know',
          content,
          sourceName: null,
          sourceUrl: 'https://openai.com/blog',
          isFeatured: true,
          slug: 'gpt-5-is-here',
          readingTimeMinutes: 2,
          authorId: 'admin-1',
          tags: { create: [{ tagId }] },
        },
        select: expect.any(Object) as unknown,
      });
      expect(response.body).toEqual({
        message: 'Article created as a draft',
        data: { ...formatted, stats: noStats },
      });
      expect(prisma.articleFeedback.groupBy).not.toHaveBeenCalled();
    });

    it('retries with a random suffix when the generated slug is taken', async () => {
      prisma.article.create
        .mockRejectedValueOnce(databaseError('P2002'))
        .mockResolvedValueOnce(article);

      await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send(validBody)
        .expect(201);

      const [first, second] = (
        prisma.article.create.mock.calls as CreateCall[]
      ).map(([args]) => args.data.slug);
      expect(first).toBe('gpt-5-is-here');
      expect(second).toMatch(/^gpt-5-is-here-[0-9a-f]{6}$/);
    });

    it('gives up with 409 after three generated slug collisions', async () => {
      prisma.article.create.mockRejectedValue(databaseError('P2002'));

      const response = await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send(validBody)
        .expect(409);

      expect(prisma.article.create).toHaveBeenCalledTimes(3);
      expect(response.body).toMatchObject({
        message: 'An article with this slug already exists',
      });
    });

    it('never rewrites an explicit slug that is taken', async () => {
      prisma.article.create.mockRejectedValue(databaseError('P2002'));

      await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send({ ...validBody, slug: 'custom-slug' })
        .expect(409);

      expect(prisma.article.create).toHaveBeenCalledTimes(1);
      const [[args]] = prisma.article.create.mock.calls as CreateCall[];
      expect(args.data.slug).toBe('custom-slug');
    });

    it('returns 400 when a tag does not exist', async () => {
      prisma.article.create.mockRejectedValue(databaseError('P2003'));

      const response = await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send({ ...validBody, tagIds: [tagId] })
        .expect(400);

      expect(response.body).toMatchObject({
        message: 'One or more selected tags are invalid',
      });
    });

    it.each([
      {},
      { ...validBody, title: '   ' },
      { ...validBody, title: 'a'.repeat(201) },
      { ...validBody, excerpt: '' },
      { ...validBody, excerpt: 'a'.repeat(301) },
      { ...validBody, content: ' \n\t ' },
      { ...validBody, content: 'a'.repeat(50_001) },
      { ...validBody, slug: 'Bad Slug' },
      { ...validBody, slug: 'bad--slug' },
      { ...validBody, slug: '-bad' },
      { ...validBody, slug: 'UPPER' },
      { ...validBody, slug: 'a'.repeat(101) },
      { ...validBody, slug: null },
      { ...validBody, sourceName: 'a'.repeat(101) },
      { ...validBody, sourceUrl: 'not-a-url' },
      { ...validBody, sourceUrl: 'ftp://example.com/file' },
      { ...validBody, sourceUrl: 'javascript:alert(1)' },
      { ...validBody, tagIds: Array.from({ length: 6 }, () => randomUUID()) },
      { ...validBody, tagIds: [tagId, tagId] },
      { ...validBody, tagIds: ['not-a-uuid'] },
      { ...validBody, tagIds: null },
      { ...validBody, isFeatured: 'yes' },
      { ...validBody, isFeatured: null },
      { ...validBody, status: ArticleStatus.PUBLISHED },
      { ...validBody, authorId: 'admin-2' },
      { ...validBody, readingTimeMinutes: 99 },
      { ...validBody, publishedAt: '2026-12-01T00:00:00Z' },
    ])('rejects invalid bodies (case %#) before writing', async (body) => {
      await request(app.getHttpServer())
        .post('/article')
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(prisma.article.create).not.toHaveBeenCalled();
    });
  });

  describe('GET /article', () => {
    it('lists all statuses with default pagination and per-article stats', async () => {
      prisma.articleFeedback.groupBy.mockResolvedValue([
        { articleId: id, helpful: true, _count: { _all: 4 } },
        { articleId: id, helpful: false, _count: { _all: 1 } },
      ]);

      const response = await request(app.getHttpServer())
        .get('/article')
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.findMany).toHaveBeenCalledWith({
        where: {},
        skip: 0,
        take: 20,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: expect.any(Object) as unknown,
      });
      expect(response.body).toEqual({
        data: [
          {
            ...formatted,
            stats: { helpfulCount: 4, notHelpfulCount: 1, total: 5 },
          },
        ],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    });

    it('applies status, search, tag and a false featured filter', async () => {
      await request(app.getHttpServer())
        .get('/article')
        .query({
          status: ' published ',
          search: '  gpt  ',
          tagId,
          featured: 'false',
          page: 2,
          limit: 5,
        })
        .set('Cookie', cookie)
        .expect(200);

      const where = {
        status: ArticleStatus.PUBLISHED,
        tags: { some: { tagId } },
        isFeatured: false,
        OR: [
          { title: { contains: 'gpt', mode: 'insensitive' } },
          { excerpt: { contains: 'gpt', mode: 'insensitive' } },
        ],
      };
      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where, skip: 5, take: 5 }),
      );
      expect(prisma.article.count).toHaveBeenCalledWith({ where });
    });

    it.each([
      'status=LIVE',
      'featured=maybe',
      'featured=true&featured=false',
      'tagId=not-a-uuid',
      'limit=0',
      'limit=101',
      `search=${'a'.repeat(101)}`,
      'unknown=value',
    ])('rejects invalid list parameters (%s)', async (query) => {
      await request(app.getHttpServer())
        .get(`/article?${query}`)
        .set('Cookie', cookie)
        .expect(400);
      expect(prisma.article.findMany).not.toHaveBeenCalled();
    });
  });

  describe('GET /article/:id', () => {
    it('returns the full article with content and stats', async () => {
      prisma.articleFeedback.groupBy.mockResolvedValue([
        { articleId: id, helpful: true, _count: { _all: 2 } },
      ]);

      const response = await request(app.getHttpServer())
        .get(`/article/${id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body).toEqual({
        data: {
          ...formatted,
          stats: { helpfulCount: 2, notHelpfulCount: 0, total: 2 },
        },
      });
    });

    it('returns 404 for a missing article and 400 for a malformed ID', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await request(app.getHttpServer())
        .get(`/article/${id}`)
        .set('Cookie', cookie)
        .expect(404);
      await request(app.getHttpServer())
        .get('/article/not-a-uuid')
        .set('Cookie', cookie)
        .expect(400);
    });
  });

  describe('PATCH /article/:id', () => {
    it('recomputes the reading time and replaces tags in one transaction', async () => {
      const content = 'word '.repeat(450);

      const response = await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ content, tagIds: [tagId] })
        .expect(200);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id },
        data: { content, readingTimeMinutes: 3 },
        select: { id: true },
      });
      expect(prisma.articleTag.deleteMany).toHaveBeenCalledWith({
        where: { articleId: id },
      });
      expect(prisma.articleTag.createMany).toHaveBeenCalledWith({
        data: [{ articleId: id, tagId }],
      });
      expect(response.body).toMatchObject({
        message: 'Article updated successfully',
        data: { id, stats: noStats },
      });
    });

    it('keeps the slug and tags when only the title changes', async () => {
      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ title: '  A brand new title  ' })
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id },
        data: { title: 'A brand new title' },
        select: { id: true },
      });
      expect(prisma.articleTag.deleteMany).not.toHaveBeenCalled();
    });

    it('clears optional source fields with null or blank values', async () => {
      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ sourceName: null, sourceUrl: '  ' })
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { sourceName: null, sourceUrl: null },
        }),
      );
    });

    it.each([
      { title: null },
      { excerpt: null },
      { content: null },
      { slug: null },
      { tagIds: null },
      { isFeatured: null },
      { status: ArticleStatus.PUBLISHED },
    ])('rejects %p', async (body) => {
      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(prisma.article.update).not.toHaveBeenCalled();
    });

    it('returns 409 when the new slug is taken and 404 when the article is missing', async () => {
      prisma.article.update.mockRejectedValueOnce(databaseError('P2002'));
      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ slug: 'taken-slug' })
        .expect(409);

      prisma.article.update.mockRejectedValueOnce(databaseError('P2025'));
      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ title: 'New title' })
        .expect(404);
    });

    it('returns 400 when a replacement tag does not exist', async () => {
      prisma.articleTag.createMany.mockRejectedValue(databaseError('P2003'));

      await request(app.getHttpServer())
        .patch(`/article/${id}`)
        .set('Cookie', cookie)
        .send({ tagIds: [tagId] })
        .expect(400);
    });
  });

  describe('publishing', () => {
    it('publishes a draft and stamps publishedAt', async () => {
      prisma.article.findUnique.mockResolvedValue({
        status: ArticleStatus.DRAFT,
        publishedAt: null,
      });

      const response = await request(app.getHttpServer())
        .post(`/article/${id}/publish`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id, status: ArticleStatus.DRAFT },
        data: {
          status: ArticleStatus.PUBLISHED,
          publishedAt: expect.any(Date) as unknown,
        },
        select: expect.any(Object) as unknown,
      });
      expect(response.body).toMatchObject({ message: 'Article published' });
    });

    it('keeps the original publishedAt when republishing an archived article', async () => {
      prisma.article.findUnique.mockResolvedValue({
        status: ArticleStatus.ARCHIVED,
        publishedAt,
      });

      await request(app.getHttpServer())
        .post(`/article/${id}/publish`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id, status: ArticleStatus.ARCHIVED },
          data: { status: ArticleStatus.PUBLISHED, publishedAt },
        }),
      );
    });

    it('archives a published article', async () => {
      prisma.article.findUnique.mockResolvedValue({
        status: ArticleStatus.PUBLISHED,
        publishedAt,
      });

      await request(app.getHttpServer())
        .post(`/article/${id}/archive`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id, status: ArticleStatus.PUBLISHED },
          data: { status: ArticleStatus.ARCHIVED },
        }),
      );
    });

    it.each([
      ['publish', ArticleStatus.PUBLISHED, 'Article is already published'],
      [
        'archive',
        ArticleStatus.DRAFT,
        'Only published articles can be archived',
      ],
      [
        'archive',
        ArticleStatus.ARCHIVED,
        'Only published articles can be archived',
      ],
    ])(
      'refuses to %s an article that is %s',
      async (action, status, message) => {
        prisma.article.findUnique.mockResolvedValue({ status, publishedAt });

        const response = await request(app.getHttpServer())
          .post(`/article/${id}/${action}`)
          .set('Cookie', cookie)
          .expect(409);

        expect(response.body).toMatchObject({ message });
        expect(prisma.article.update).not.toHaveBeenCalled();
      },
    );

    it('returns 409 when the status changed during the request', async () => {
      prisma.article.findUnique.mockResolvedValue({
        status: ArticleStatus.DRAFT,
        publishedAt: null,
      });
      prisma.article.update.mockRejectedValue(databaseError('P2025'));

      await request(app.getHttpServer())
        .post(`/article/${id}/publish`)
        .set('Cookie', cookie)
        .expect(409);
    });

    it.each(['publish', 'archive'])(
      'returns 404 when publishing actions target a missing article (%s)',
      async (action) => {
        prisma.article.findUnique.mockResolvedValue(null);

        await request(app.getHttpServer())
          .post(`/article/${id}/${action}`)
          .set('Cookie', cookie)
          .expect(404);
      },
    );
  });

  describe('DELETE /article/:id', () => {
    it('deletes a draft or archived article and its cover image', async () => {
      prisma.article.delete.mockResolvedValue({
        coverImagePublicId: 'dev-mentor/articles/cover',
      });

      const response = await request(app.getHttpServer())
        .delete(`/article/${id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.delete).toHaveBeenCalledWith({
        where: {
          id,
          status: { in: [ArticleStatus.DRAFT, ArticleStatus.ARCHIVED] },
        },
        select: { coverImagePublicId: true },
      });
      expect(cloudinary.delete).toHaveBeenCalledWith(
        'dev-mentor/articles/cover',
      );
      expect(response.body).toEqual({
        message: 'Article deleted successfully',
      });
    });

    it('refuses to delete a published article', async () => {
      prisma.article.delete.mockRejectedValue(databaseError('P2025'));
      prisma.article.findUnique.mockResolvedValue({
        status: ArticleStatus.PUBLISHED,
        publishedAt,
      });

      const response = await request(app.getHttpServer())
        .delete(`/article/${id}`)
        .set('Cookie', cookie)
        .expect(409);

      expect(response.body).toMatchObject({
        message: 'Archive the article before deleting it',
      });
      expect(cloudinary.delete).not.toHaveBeenCalled();
    });

    it('returns 404 for a missing article', async () => {
      prisma.article.delete.mockRejectedValue(databaseError('P2025'));
      prisma.article.findUnique.mockResolvedValue(null);

      await request(app.getHttpServer())
        .delete(`/article/${id}`)
        .set('Cookie', cookie)
        .expect(404);
    });
  });

  describe('cover and content images', () => {
    it('uploads a cover image and removes the previous one', async () => {
      prisma.article.findUnique.mockResolvedValue({
        coverImagePublicId: 'dev-mentor/articles/old',
      });

      await request(app.getHttpServer())
        .put(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .attach('cover', png, {
          filename: 'cover.png',
          contentType: 'image/png',
        })
        .expect(200);

      expect(cloudinary.upload).toHaveBeenCalledWith(png, 'articles', {
        resource_type: 'image',
        transformation: [{ width: 1600, crop: 'limit' }],
      });
      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id },
          data: {
            coverImageUrl: 'https://images.example/articles/new.png',
            coverImagePublicId: 'dev-mentor/articles/new',
          },
        }),
      );
      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/articles/old');
    });

    it('checks the article exists before uploading', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await request(app.getHttpServer())
        .put(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .attach('cover', png, 'cover.png')
        .expect(404);

      expect(cloudinary.upload).not.toHaveBeenCalled();
    });

    it('rejects missing and spoofed cover files', async () => {
      await request(app.getHttpServer())
        .put(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .expect(400);
      await request(app.getHttpServer())
        .put(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .attach('cover', Buffer.from('not an image'), {
          filename: 'fake.png',
          contentType: 'image/png',
        })
        .expect(400);

      expect(cloudinary.upload).not.toHaveBeenCalled();
    });

    it('deletes the new upload when saving it fails', async () => {
      prisma.article.findUnique.mockResolvedValue({
        coverImagePublicId: 'dev-mentor/articles/old',
      });
      prisma.article.update.mockRejectedValue(new Error('Database down'));

      await request(app.getHttpServer())
        .put(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .attach('cover', png, 'cover.png')
        .expect(500);

      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/articles/new');
      expect(cloudinary.delete).not.toHaveBeenCalledWith(
        'dev-mentor/articles/old',
      );
    });

    it('removes the cover image', async () => {
      prisma.article.findUnique.mockResolvedValue({
        coverImagePublicId: 'dev-mentor/articles/old',
      });

      await request(app.getHttpServer())
        .delete(`/article/${id}/cover`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { coverImageUrl: null, coverImagePublicId: null },
        }),
      );
      expect(cloudinary.delete).toHaveBeenCalledWith('dev-mentor/articles/old');
    });

    it('uploads an inline image and returns its URL for the markdown body', async () => {
      const response = await request(app.getHttpServer())
        .post('/article/images')
        .set('Cookie', cookie)
        .attach('image', png, 'diagram.png')
        .expect(201);

      expect(response.body).toEqual({
        message: 'Image uploaded successfully',
        data: {
          url: 'https://images.example/articles/new.png',
          width: 1200,
          height: 630,
        },
      });
    });
  });

  describe('feedback moderation', () => {
    it('lists feedback newest first with boolean filters', async () => {
      const response = await request(app.getHttpServer())
        .get(`/article/${id}/feedback`)
        .query({ helpful: 'false', hasComment: 'true' })
        .set('Cookie', cookie)
        .expect(200);

      const where = { articleId: id, helpful: false, comment: { not: null } };
      expect(prisma.articleFeedback.findMany).toHaveBeenCalledWith({
        where,
        skip: 0,
        take: 20,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: expect.any(Object) as unknown,
      });
      expect(prisma.articleFeedback.count).toHaveBeenCalledWith({ where });
      expect(response.body).toEqual({
        data: [JSON.parse(JSON.stringify(feedback)) as unknown],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    });

    it('filters feedback without a comment', async () => {
      await request(app.getHttpServer())
        .get(`/article/${id}/feedback?hasComment=false`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.articleFeedback.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { articleId: id, comment: null } }),
      );
    });

    it('returns 404 for feedback of a missing article', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await request(app.getHttpServer())
        .get(`/article/${id}/feedback`)
        .set('Cookie', cookie)
        .expect(404);

      expect(prisma.articleFeedback.findMany).not.toHaveBeenCalled();
    });

    it('deletes feedback that belongs to the article', async () => {
      await request(app.getHttpServer())
        .delete(`/article/${id}/feedback/${feedbackId}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(prisma.articleFeedback.deleteMany).toHaveBeenCalledWith({
        where: { id: feedbackId, articleId: id },
      });
    });

    it('returns 404 when the feedback does not exist on this article', async () => {
      prisma.articleFeedback.deleteMany.mockResolvedValue({ count: 0 });

      const response = await request(app.getHttpServer())
        .delete(`/article/${id}/feedback/${feedbackId}`)
        .set('Cookie', cookie)
        .expect(404);

      expect(response.body).toMatchObject({ message: 'Feedback not found' });
    });
  });
});
