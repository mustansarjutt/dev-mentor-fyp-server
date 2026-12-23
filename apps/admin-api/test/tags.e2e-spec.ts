import { CloudinaryService, cloudinaryConfig } from '@app/cloudinary';
import { Prisma, PrismaService, databaseConfig } from '@app/prisma';
import { RedisService, redisConfig } from '@app/redis';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ADMIN_ACCESS_TOKEN_COOKIE } from '../src/admin/admin.constants';
import { adminAuthConfig } from '../src/admin/configs/admin-auth.config';
import { adminSeedConfig } from '../src/admin/configs/admin-seed.config';
import { adminConfig } from '../src/config/admin.config';

describe('Tag routes (e2e)', () => {
  let app: INestApplication<App>;
  let cookie: string;
  const id = '905ed9d2-455b-4596-8512-dd6f916716fd';
  const tag = {
    id,
    name: 'data structures',
    slug: 'data-structures',
    createdAt: new Date('2026-10-27T00:00:00Z'),
  };
  const prisma = {
    admin: { findUnique: jest.fn() },
    tag: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    snippetTag: { count: jest.fn() },
    articleTag: { count: jest.fn() },
    $transaction: jest.fn(),
  };
  const redis = { exists: jest.fn() };
  const routes = [
    ['post', '/tag'],
    ['get', '/tag'],
    ['get', `/tag/${id}`],
    ['patch', `/tag/${id}`],
    ['delete', `/tag/${id}`],
  ] as const;

  function databaseError(code: string) {
    return new Prisma.PrismaClientKnownRequestError('Database constraint', {
      code,
      clientVersion: 'test',
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(RedisService)
      .useValue(redis)
      .overrideProvider(CloudinaryService)
      .useValue({})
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
      jti: 'tag-session',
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
    prisma.tag.create.mockResolvedValue(tag);
    prisma.tag.findUnique.mockResolvedValue(tag);
    prisma.tag.findMany.mockResolvedValue([tag]);
    prisma.tag.count.mockResolvedValue(1);
    prisma.tag.update.mockResolvedValue(tag);
    prisma.tag.delete.mockResolvedValue(tag);
    prisma.snippetTag.count.mockResolvedValue(0);
    prisma.articleTag.count.mockResolvedValue(0);
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(routes)(
    'requires an admin cookie for %s %s',
    async (method, path) => {
      await request(app.getHttpServer())[method](path).expect(401);
      for (const query of Object.values(prisma.tag)) {
        expect(query).not.toHaveBeenCalled();
      }
    },
  );

  it('does not accept the main API cookie as admin authentication', async () => {
    await request(app.getHttpServer())
      .get('/tag')
      .set('Cookie', cookie.replace(ADMIN_ACCESS_TOKEN_COOKIE, 'access_token'))
      .expect(401);
    expect(prisma.tag.findMany).not.toHaveBeenCalled();
  });

  it('rejects revoked admin sessions before accessing tags', async () => {
    redis.exists.mockResolvedValue(true);
    await request(app.getHttpServer())
      .get('/tag')
      .set('Cookie', cookie)
      .expect(401);
    expect(prisma.tag.findMany).not.toHaveBeenCalled();
  });

  it.each(['post', 'patch'] as const)(
    'normalizes names and derives slugs on %s',
    async (method) => {
      const response = await request(app.getHttpServer())
        [method](method === 'post' ? '/tag' : `/tag/${id}`)
        .set('Cookie', cookie)
        .send({ name: '  Data \t  Structures\n ' })
        .expect(method === 'post' ? 201 : 200);

      expect(response.body).toMatchObject({
        message: `Tag ${method === 'post' ? 'created' : 'updated'} successfully`,
        [method === 'post' ? 'data' : 'tag']: {
          ...tag,
          createdAt: tag.createdAt.toISOString(),
        },
      });
      const query = method === 'post' ? prisma.tag.create : prisma.tag.update;
      expect(query).toHaveBeenCalledWith({
        ...(method === 'patch' ? { where: { id } } : {}),
        data: { name: 'data structures', slug: 'data-structures' },
      });
    },
  );

  it.each(['C', 'C++', 'C#', 'Node.js', 'a'.repeat(40)])(
    'accepts the tag %s without stripping punctuation',
    async (name) => {
      await request(app.getHttpServer())
        .post('/tag')
        .set('Cookie', cookie)
        .send({ name })
        .expect(201);
      expect(prisma.tag.create).toHaveBeenCalledWith({
        data: { name: name.toLowerCase(), slug: name.toLowerCase() },
      });
    },
  );

  describe.each(['post', 'patch'] as const)('%s input validation', (method) => {
    it.each([
      {},
      { name: '' },
      { name: ' \t\n ' },
      { name: null },
      { name: 123 },
      { name: true },
      { name: ['react'] },
      { name: { value: 'react' } },
      { name: 'a'.repeat(41) },
      { name: '\u0130'.repeat(40) },
      { name: 'react', slug: 'custom-slug' },
      { name: 'react', id },
    ])('rejects invalid bodies (%p) before writing', async (body) => {
      await request(app.getHttpServer())
        [method](method === 'post' ? '/tag' : `/tag/${id}`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(prisma.tag.create).not.toHaveBeenCalled();
      expect(prisma.tag.update).not.toHaveBeenCalled();
    });
  });

  it('lists tags with default pagination and a stable order', async () => {
    const response = await request(app.getHttpServer())
      .get('/tag')
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body).toEqual({
      data: [{ ...tag, createdAt: tag.createdAt.toISOString() }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(prisma.tag.findMany).toHaveBeenCalledWith({
      where: {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 0,
      take: 20,
    });
  });

  it('searches names and slugs and paginates the filtered total', async () => {
    prisma.tag.count.mockResolvedValue(5);
    const response = await request(app.getHttpServer())
      .get('/tag')
      .query({ search: '  Data  ', page: 2, limit: 2 })
      .set('Cookie', cookie)
      .expect(200);
    const where = {
      OR: [
        { name: { contains: 'Data', mode: 'insensitive' } },
        { slug: { contains: 'Data', mode: 'insensitive' } },
      ],
    };
    expect(prisma.tag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 2, take: 2 }),
    );
    expect(prisma.tag.count).toHaveBeenCalledWith({ where });
    expect(response.body).toMatchObject({
      meta: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });
  });

  it('returns an empty page and treats blank search as unfiltered', async () => {
    prisma.tag.findMany.mockResolvedValue([]);
    prisma.tag.count.mockResolvedValue(0);
    const response = await request(app.getHttpServer())
      .get('/tag')
      .query({ search: '   ' })
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body).toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    expect(prisma.tag.count).toHaveBeenCalledWith({ where: {} });
  });

  it.each([
    'page=0',
    'page=-1',
    'page=1.5',
    'page=1000001',
    'page=Infinity',
    'page=abc',
    'page=',
    'page=1&page=2',
    'limit=0',
    'limit=101',
    'limit=2.5',
    'limit=abc',
    'search=react&search=python',
    `search=${'a'.repeat(41)}`,
    'unknown=value',
  ])('rejects invalid list parameters (%s)', async (query) => {
    await request(app.getHttpServer())
      .get(`/tag?${query}`)
      .set('Cookie', cookie)
      .expect(400);
    expect(prisma.tag.findMany).not.toHaveBeenCalled();
    expect(prisma.tag.count).not.toHaveBeenCalled();
  });

  it('gets a tag by ID', async () => {
    const response = await request(app.getHttpServer())
      .get(`/tag/${id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body).toEqual({
      data: { ...tag, createdAt: tag.createdAt.toISOString() },
    });
    expect(prisma.tag.findUnique).toHaveBeenCalledWith({ where: { id } });
  });

  it.each(['get', 'patch', 'delete'] as const)(
    'rejects invalid IDs for %s',
    async (method) => {
      await request(app.getHttpServer())
        [method]('/tag/not-a-uuid')
        .set('Cookie', cookie)
        .send({ name: 'react' })
        .expect(400);
      for (const query of Object.values(prisma.tag)) {
        expect(query).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['get', 'patch', 'delete'] as const)(
    'returns 404 for missing tags on %s',
    async (method) => {
      prisma.tag.findUnique.mockResolvedValue(null);
      prisma.tag.update.mockRejectedValue(databaseError('P2025'));
      prisma.tag.delete.mockRejectedValue(databaseError('P2025'));
      const response = await request(app.getHttpServer())
        [method](`/tag/${id}`)
        .set('Cookie', cookie)
        .send({ name: 'react' })
        .expect(404);
      expect(response.body).toMatchObject({ message: 'Tag not found' });
    },
  );

  it.each(['post', 'patch'] as const)(
    'returns 409 when %s hits a name or slug uniqueness constraint',
    async (method) => {
      prisma.tag.create.mockRejectedValue(databaseError('P2002'));
      prisma.tag.update.mockRejectedValue(databaseError('P2002'));
      const response = await request(app.getHttpServer())
        [method](method === 'post' ? '/tag' : `/tag/${id}`)
        .set('Cookie', cookie)
        .send({ name: 'data-structures' })
        .expect(409);
      expect(response.body).toMatchObject({
        message: 'A tag with this name or slug already exists',
      });
    },
  );

  it('deletes an unused tag', async () => {
    const response = await request(app.getHttpServer())
      .delete(`/tag/${id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(response.body).toEqual({ message: 'Tag deleted successfully' });
    expect(prisma.tag.delete).toHaveBeenCalledWith({ where: { id } });
  });

  it.each(['snippetTag', 'articleTag'] as const)(
    'returns 409 without deleting when the tag is used by a %s',
    async (relation) => {
      prisma[relation].count.mockResolvedValue(2);
      const response = await request(app.getHttpServer())
        .delete(`/tag/${id}`)
        .set('Cookie', cookie)
        .expect(409);
      expect(response.body).toMatchObject({
        message:
          'Tag cannot be deleted as it is in use by snippets or articles',
      });
      expect(prisma[relation].count).toHaveBeenCalledWith({
        where: { tagId: id },
      });
      expect(prisma.tag.delete).not.toHaveBeenCalled();
    },
  );

  it('returns 409 when the database prevents deleting an in-use tag', async () => {
    prisma.tag.delete.mockRejectedValue(databaseError('P2003'));
    const response = await request(app.getHttpServer())
      .delete(`/tag/${id}`)
      .set('Cookie', cookie)
      .expect(409);
    expect(response.body).toMatchObject({
      message: 'Tag cannot be deleted as it is in use by snippets or articles',
    });
  });

  it('does not disguise unexpected database failures as client errors', async () => {
    prisma.tag.create.mockRejectedValue(new Error('Database unavailable'));
    await request(app.getHttpServer())
      .post('/tag')
      .set('Cookie', cookie)
      .send({ name: 'react' })
      .expect(500);
  });
});
