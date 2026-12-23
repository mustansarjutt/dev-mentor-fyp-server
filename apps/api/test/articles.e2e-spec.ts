import {
  ArticleStatus,
  PrismaModule,
  PrismaService,
  UserRole,
  UserStatus,
  databaseConfig,
} from '@app/prisma';
import { RedisModule, RedisService, redisConfig } from '@app/redis';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ArticleFeedbackModule } from '../src/article-feedback/article-feedback.module';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.constants';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { ReadonlyModules } from '../src/readonly-modules/readonly.module';

describe('Tech news articles (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const articleId = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
  const user = {
    id: 'user-1',
    firstName: 'Jane',
    lastName: 'Dev',
    email: 'jane@example.com',
    role: UserRole.JUNIOR_DEVELOPER,
    status: UserStatus.ACTIVE,
  };
  const article = {
    id: articleId,
    slug: 'gpt-5-is-here',
    title: 'GPT-5 Is Here',
    excerpt: 'What developers need to know',
    coverImageUrl: null,
    readingTimeMinutes: 3,
    isFeatured: false,
    sourceName: null,
    publishedAt: new Date('2026-12-10T08:00:00Z'),
    author: { firstName: 'Ada', lastName: 'Admin', avatarUrl: null },
    tags: [{ tag: { id: 'tag-1', name: 'ai', slug: 'ai' } }],
  };
  const detail = {
    ...article,
    content: '# GPT-5\n\n```ts\nconst x = 1;\n```',
    sourceUrl: 'https://openai.com/blog',
    updatedAt: new Date('2026-12-11T08:00:00Z'),
  };
  const feedback = {
    helpful: true,
    comment: 'Great summary',
    createdAt: new Date('2026-12-12T00:00:00Z'),
    updatedAt: new Date('2026-12-12T00:00:00Z'),
  };
  const prisma = {
    user: { findUnique: jest.fn() },
    article: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
    articleFeedback: {
      groupBy: jest.fn(),
      upsert: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  function cookieFor(sub = user.id) {
    const token = jwt.sign({ sub, email: user.email, role: user.role });
    return `${ACCESS_TOKEN_COOKIE}=${token}`;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PrismaModule,
        RedisModule,
        JwtModule.register({ secret: 'test-user-secret-'.repeat(3) }),
        ReadonlyModules,
        ArticleFeedbackModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(RedisService)
      .useValue({})
      .overrideProvider(databaseConfig.KEY)
      .useValue({})
      .overrideProvider(redisConfig.KEY)
      .useValue({})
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
    jwt = moduleRef.get(JwtService);
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.article.findMany.mockResolvedValue([article]);
    prisma.article.count.mockResolvedValue(1);
    prisma.article.findUnique.mockImplementation(
      ({ select }: { select: Record<string, unknown> }) =>
        Promise.resolve(select.content ? detail : { id: articleId }),
    );
    prisma.articleFeedback.groupBy.mockResolvedValue([
      { helpful: true, _count: { _all: 3 } },
      { helpful: false, _count: { _all: 1 } },
    ]);
    prisma.articleFeedback.upsert.mockResolvedValue(feedback);
    prisma.articleFeedback.findUnique.mockResolvedValue(feedback);
    prisma.articleFeedback.deleteMany.mockResolvedValue({ count: 1 });
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('reading (public)', () => {
    it('lists published articles without a login', async () => {
      const response = await request(app.getHttpServer())
        .get('/readonly/articles')
        .expect(200);

      expect(response.body).toEqual({
        data: [
          {
            ...(JSON.parse(JSON.stringify(article)) as object),
            tags: [{ id: 'tag-1', name: 'ai', slug: 'ai' }],
          },
        ],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: ArticleStatus.PUBLISHED } }),
      );
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('treats featured=false as false', async () => {
      await request(app.getHttpServer())
        .get('/readonly/articles?featured=false')
        .expect(200);

      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: ArticleStatus.PUBLISHED, isFeatured: false },
        }),
      );
    });

    it('returns the markdown body and feedback stats by slug', async () => {
      const response = await request(app.getHttpServer())
        .get('/readonly/articles/gpt-5-is-here')
        .expect(200);

      expect(response.body).toMatchObject({
        data: {
          id: articleId,
          content: detail.content,
          sourceUrl: detail.sourceUrl,
          stats: { helpfulCount: 3, notHelpfulCount: 1, total: 4 },
        },
      });
    });

    it('still serves public reads when the visitor has a broken cookie', async () => {
      await request(app.getHttpServer())
        .get('/readonly/articles/gpt-5-is-here')
        .set('Cookie', `${ACCESS_TOKEN_COOKIE}=expired-or-garbage`)
        .expect(200);
    });

    it('returns 404 for slugs that are not published', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      const response = await request(app.getHttpServer())
        .get('/readonly/articles/a-draft')
        .expect(404);

      expect(response.body).toMatchObject({ message: 'Article not found' });
    });

    it.each(['featured=maybe', 'tagId=nope', 'limit=500', 'status=DRAFT'])(
      'rejects invalid list parameters (%s)',
      async (query) => {
        await request(app.getHttpServer())
          .get(`/readonly/articles?${query}`)
          .expect(400);
        expect(prisma.article.findMany).not.toHaveBeenCalled();
      },
    );
  });

  describe('feedback (logged-in users only)', () => {
    const feedbackPath = `/articles/${articleId}/feedback`;

    it.each([
      ['put', feedbackPath],
      ['get', `${feedbackPath}/me`],
      ['delete', feedbackPath],
    ] as const)('requires a login for %s %s', async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .send({ helpful: true })
        .expect(401);
      for (const query of Object.values(prisma.articleFeedback)) {
        expect(query).not.toHaveBeenCalled();
      }
    });

    it.each([UserRole.JUNIOR_DEVELOPER, UserRole.SENIOR_MENTOR])(
      'lets a %s save feedback as themselves',
      async (role) => {
        prisma.user.findUnique.mockResolvedValue({ ...user, role });

        const response = await request(app.getHttpServer())
          .put(feedbackPath)
          .set('Cookie', cookieFor())
          .send({ helpful: 'true', comment: '  Great summary  ' })
          .expect(200);

        expect(prisma.articleFeedback.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { articleId_userId: { articleId, userId: user.id } },
            update: { helpful: true, comment: 'Great summary' },
          }),
        );
        expect(response.body).toEqual({
          message: 'Feedback saved',
          data: {
            feedback: JSON.parse(JSON.stringify(feedback)) as unknown,
            stats: { helpfulCount: 3, notHelpfulCount: 1, total: 4 },
          },
        });
      },
    );

    it('blocks suspended users', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        status: UserStatus.SUSPENDED,
      });

      await request(app.getHttpServer())
        .put(feedbackPath)
        .set('Cookie', cookieFor())
        .send({ helpful: true })
        .expect(403);
      expect(prisma.articleFeedback.upsert).not.toHaveBeenCalled();
    });

    it.each([
      { helpful: true, userId: 'someone-else' },
      { helpful: true, articleId: 'other-article' },
      { helpful: 'maybe' },
      { comment: 'No vote' },
      { helpful: false, comment: 'a'.repeat(1001) },
    ])('rejects %p', async (body) => {
      await request(app.getHttpServer())
        .put(feedbackPath)
        .set('Cookie', cookieFor())
        .send(body)
        .expect(400);
      expect(prisma.articleFeedback.upsert).not.toHaveBeenCalled();
    });

    it('rejects malformed article IDs', async () => {
      await request(app.getHttpServer())
        .put('/articles/not-a-uuid/feedback')
        .set('Cookie', cookieFor())
        .send({ helpful: true })
        .expect(400);
    });

    it('returns 404 when the article is not published', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await request(app.getHttpServer())
        .put(feedbackPath)
        .set('Cookie', cookieFor())
        .send({ helpful: false })
        .expect(404);
      expect(prisma.articleFeedback.upsert).not.toHaveBeenCalled();
    });

    it('returns my feedback, or null', async () => {
      const mine = await request(app.getHttpServer())
        .get(`${feedbackPath}/me`)
        .set('Cookie', cookieFor())
        .expect(200);
      expect(mine.body).toEqual({
        data: JSON.parse(JSON.stringify(feedback)) as unknown,
      });

      prisma.articleFeedback.findUnique.mockResolvedValue(null);
      const none = await request(app.getHttpServer())
        .get(`${feedbackPath}/me`)
        .set('Cookie', cookieFor())
        .expect(200);
      expect(none.body).toEqual({ data: null });
    });

    it('removes my feedback and returns the new stats', async () => {
      const response = await request(app.getHttpServer())
        .delete(feedbackPath)
        .set('Cookie', cookieFor())
        .expect(200);

      expect(prisma.articleFeedback.deleteMany).toHaveBeenCalledWith({
        where: { articleId, userId: user.id },
      });
      expect(response.body).toMatchObject({
        message: 'Feedback removed',
        data: { stats: { total: 4 } },
      });
    });
  });
});
