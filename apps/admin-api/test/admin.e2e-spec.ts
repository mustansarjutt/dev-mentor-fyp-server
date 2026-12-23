import { CloudinaryService, cloudinaryConfig } from '@app/cloudinary';
import { Admin, Prisma, PrismaService, databaseConfig } from '@app/prisma';
import { RedisService, redisConfig } from '@app/redis';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { adminAuthConfig } from '../src/admin/configs/admin-auth.config';
import { adminSeedConfig } from '../src/admin/configs/admin-seed.config';
import {
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_TOKEN_BLACKLIST_PREFIX,
  AVATAR_MAX_BYTES,
} from '../src/admin/admin.constants';
import type { AdminJwtPayload } from '../src/admin/admin.types';
import { adminConfig } from '../src/config/admin.config';

type Query = {
  where?: { id?: string; email?: string };
  select?: Record<string, boolean>;
  omit?: Record<string, boolean>;
};

type AdminResponse = {
  message: string;
  admin: Omit<Admin, 'password' | 'avatarPublicId'>;
};

describe('Admin routes (e2e)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  let record: Admin | null;
  let passwordHash: string;
  const password = 'Admin#12345';
  const seed = {
    key: 'seed-key-for-tests-'.repeat(3),
    firstName: 'Seed',
    lastName: 'Admin',
    email: 'admin@example.com',
    password,
  };
  const revoked = new Map<string, string>();
  const prisma = {
    admin: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const redis = { exists: jest.fn(), set: jest.fn() };
  const cloudinary = { upload: jest.fn(), delete: jest.fn() };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );

  function project(query: Query) {
    if (!record) return null;
    return Object.fromEntries(
      Object.entries(record).filter(([field]) =>
        query.select ? query.select[field] : !query.omit?.[field],
      ),
    );
  }

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(password, 4);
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
      .useValue({ port: 0, isProduction: true, corsOrigins: [] })
      .overrideProvider(adminAuthConfig.KEY)
      .useValue({
        jwtSecret: 'test-admin-secret-'.repeat(3),
        jwtExpiresInSeconds: 900,
      })
      .overrideProvider(adminSeedConfig.KEY)
      .useValue({ credentials: seed })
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
    revoked.clear();
    record = {
      id: 'admin-1',
      firstName: 'Original',
      lastName: 'Admin',
      email: seed.email,
      password: passwordHash,
      avatarUrl: null,
      avatarPublicId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.admin.findUnique.mockImplementation((query: Query) => {
      const found =
        record &&
        (!query.where?.id || query.where.id === record.id) &&
        (!query.where?.email || query.where.email === record.email);
      return Promise.resolve(found ? project(query) : null);
    });
    prisma.admin.findUniqueOrThrow.mockImplementation((query: Query) =>
      Promise.resolve(project(query)),
    );
    prisma.admin.create.mockImplementation(
      (
        query: Query & {
          data: Pick<Admin, 'firstName' | 'lastName' | 'email' | 'password'>;
        },
      ) => {
        record = {
          id: 'admin-1',
          ...query.data,
          avatarUrl: null,
          avatarPublicId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        return Promise.resolve(project(query));
      },
    );
    prisma.admin.update.mockImplementation(
      (query: Query & { data: Partial<Admin> }) => {
        record = { ...record!, ...query.data };
        return Promise.resolve(project(query));
      },
    );
    redis.exists.mockImplementation((key: string) =>
      Promise.resolve(revoked.has(key)),
    );
    redis.set.mockImplementation((key: string, value: string) => {
      revoked.set(key, value);
      return Promise.resolve();
    });
    cloudinary.upload.mockResolvedValue({
      secure_url: 'https://images.example/new.png',
      public_id: 'admins/new',
    });
    cloudinary.delete.mockResolvedValue(true);
  });

  afterAll(async () => {
    await app?.close();
  });

  async function login() {
    const response = await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: seed.email, password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    return cookies
      .find((cookie) => cookie.startsWith(`${ADMIN_ACCESS_TOKEN_COOKIE}=`))!
      .split(';')[0];
  }

  function cookieFor(payload: object, options = {}) {
    return `${ADMIN_ACCESS_TOKEN_COOKIE}=${jwt.sign(payload, options)}`;
  }

  it.each([undefined, 'wrong-key', 'x'.repeat(seed.key.length)])(
    'rejects seed requests with key %s',
    async (key) => {
      const call = request(app.getHttpServer()).post('/admin/seed');
      if (key) call.set('X-Seed-Key', key);
      await call.expect(401);
      expect(prisma.admin.create).not.toHaveBeenCalled();
    },
  );

  it('seeds only configured text fields, hashes the password, and does not log in or upload an avatar', async () => {
    record = null;
    const response = await request(app.getHttpServer())
      .post('/admin/seed')
      .set('X-Seed-Key', seed.key)
      .send({
        firstName: 'Injected',
        email: 'attacker@example.com',
        avatarUrl: 'https://example.com/avatar.png',
      })
      .expect(201);
    expect(response.body).toMatchObject({
      admin: {
        firstName: seed.firstName,
        lastName: seed.lastName,
        email: seed.email,
        avatarUrl: null,
      },
    });
    expect((response.body as AdminResponse).admin).not.toHaveProperty(
      'password',
    );
    expect((response.body as AdminResponse).admin).not.toHaveProperty(
      'avatarPublicId',
    );
    expect(response.headers['set-cookie']).toBeUndefined();
    await expect(bcrypt.compare(password, record!.password)).resolves.toBe(
      true,
    );
    expect(cloudinary.upload).not.toHaveBeenCalled();
    const [query] = prisma.admin.create.mock.calls[0] as [{ data: object }];
    expect(query.data).not.toHaveProperty('avatarUrl');
    expect(query.data).not.toHaveProperty('avatarPublicId');
  });

  it('does not overwrite an existing admin on repeated seeding', async () => {
    await request(app.getHttpServer())
      .post('/admin/seed')
      .set('X-Seed-Key', seed.key)
      .expect(409);
    expect(prisma.admin.create).not.toHaveBeenCalled();
    expect(prisma.admin.update).not.toHaveBeenCalled();
  });

  it('handles concurrent seed requests that hit the email uniqueness constraint', async () => {
    record = null;
    prisma.admin.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.8.0',
      }),
    );
    await request(app.getHttpServer())
      .post('/admin/seed')
      .set('X-Seed-Key', seed.key)
      .expect(409);
  });

  it('normalizes login email and sets only a secure HttpOnly access-token cookie', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: '  ADMIN@EXAMPLE.COM  ', password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain(`${ADMIN_ACCESS_TOKEN_COOKIE}=`);
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('Secure');
    expect(cookies[0]).toContain('SameSite=Lax');
    expect(cookies[0]).toContain('Max-Age=900');
    expect((response.body as AdminResponse).admin).not.toHaveProperty(
      'password',
    );
    expect(response.body).not.toHaveProperty('accessToken');
    expect(response.body).not.toHaveProperty('refreshToken');
  });

  it.each([
    { email: 'missing@example.com', password },
    { email: seed.email, password: 'Wrong#123' },
  ])(
    'returns the same failure for invalid credentials',
    async (credentials) => {
      const response = await request(app.getHttpServer())
        .post('/admin/login')
        .send(credentials)
        .expect(401);
      expect((response.body as AdminResponse).message).toBe(
        'Invalid email or password',
      );
      expect(response.headers['set-cookie']).toBeUndefined();
    },
  );

  it('validates DTOs and rejects extra login fields', async () => {
    await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: 'bad', password: '' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: seed.email, password, role: 'ADMIN' })
      .expect(400);
    expect(prisma.admin.findUnique).not.toHaveBeenCalled();
  });

  it.each(['logout', 'change-password', 'avatar'])(
    'requires authentication for %s',
    async (route) => {
      const client = request(app.getHttpServer());
      const call =
        route === 'logout'
          ? client.post(`/admin/${route}`)
          : route === 'avatar'
            ? client.delete(`/admin/${route}`)
            : client.patch(`/admin/${route}`);
      await call.expect(401);
    },
  );

  it('rejects user-app cookies and user-app JWTs even if signed with the admin secret', async () => {
    const token = jwt.sign(
      { sub: 'admin-1', email: seed.email, role: 'JUNIOR_DEVELOPER' },
      { issuer: 'user-api', audience: 'user-api' },
    );
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', `access_token=${token}`)
      .expect(401);
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', `${ADMIN_ACCESS_TOKEN_COOKIE}=${token}`)
      .expect(401);
  });

  it('rejects expired, tampered, and incomplete tokens before querying the database', async () => {
    const payload = { sub: 'admin-1', email: seed.email, jti: 'test-id' };
    const tokens = [
      cookieFor(payload, { expiresIn: -1 }),
      `${cookieFor(payload)}broken`,
      cookieFor({ sub: 'admin-1', email: seed.email }),
    ];
    for (const token of tokens) {
      await request(app.getHttpServer())
        .delete('/admin/avatar')
        .set('Cookie', token)
        .expect(401);
    }
    expect(prisma.admin.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a deleted admin', async () => {
    const cookie = await login();
    record = null;
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', cookie)
      .expect(401);
  });

  it('blacklists logout tokens with their remaining lifetime and rejects replay without revoking another login', async () => {
    const first = await login();
    const second = await login();
    expect(first).not.toBe(second);
    const payload = jwt.verify<AdminJwtPayload>(first.split('=')[1]);
    const response = await request(app.getHttpServer())
      .post('/admin/logout')
      .set('Cookie', first)
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies[0]).toContain(`${ADMIN_ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies[0]).toContain('Expires=Thu, 01 Jan 1970');
    const [key, value, ttl] = redis.set.mock.calls[0] as [
      string,
      string,
      number,
    ];
    expect(key).toBe(`${ADMIN_TOKEN_BLACKLIST_PREFIX}${payload.jti}`);
    expect(value).toBe('1');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(900);
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', first)
      .expect(401);
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', second)
      .expect(200);
  });

  it('does not report successful logout or clear the cookie if Redis fails', async () => {
    const cookie = await login();
    redis.set.mockRejectedValueOnce(new Error('Redis unavailable'));
    const response = await request(app.getHttpServer())
      .post('/admin/logout')
      .set('Cookie', cookie)
      .expect(500);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('fails closed when the blacklist cannot be checked', async () => {
    const cookie = await login();
    redis.exists.mockRejectedValueOnce(new Error('Redis unavailable'));
    await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', cookie)
      .expect(500);
    expect(prisma.admin.update).not.toHaveBeenCalled();
  });

  it('validates the old password and rejects unchanged or weak new passwords', async () => {
    const cookie = await login();
    for (const body of [
      { currentPassword: 'Wrong#123', newPassword: 'NewAdmin#123' },
      { currentPassword: password, newPassword: password },
      { currentPassword: password, newPassword: 'weak' },
    ]) {
      await request(app.getHttpServer())
        .patch('/admin/change-password')
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
    }
    expect(prisma.admin.update).not.toHaveBeenCalled();
  });

  it('changes the password with a hash and accepts only the new credentials afterward', async () => {
    const cookie = await login();
    const newPassword = 'NewAdmin#123';
    await request(app.getHttpServer())
      .patch('/admin/change-password')
      .set('Cookie', cookie)
      .send({ currentPassword: password, newPassword })
      .expect(200);
    expect(record!.password).not.toBe(newPassword);
    await expect(bcrypt.compare(newPassword, record!.password)).resolves.toBe(
      true,
    );
    await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: seed.email, password })
      .expect(401);
    await request(app.getHttpServer())
      .post('/admin/login')
      .send({ email: seed.email, password: newPassword })
      .expect(200);
  });

  it('uploads an avatar separately and removes the previous Cloudinary image', async () => {
    record!.avatarUrl = 'https://images.example/old.png';
    record!.avatarPublicId = 'admins/old';
    const response = await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', await login())
      .attach('avatar', png, {
        filename: 'avatar.png',
        contentType: 'image/png',
      })
      .expect(200);
    expect((response.body as AdminResponse).admin.avatarUrl).toBe(
      'https://images.example/new.png',
    );
    expect((response.body as AdminResponse).admin).not.toHaveProperty(
      'avatarPublicId',
    );
    expect((response.body as AdminResponse).admin).not.toHaveProperty(
      'password',
    );
    expect(cloudinary.upload).toHaveBeenCalledWith(
      png,
      'admins',
      expect.objectContaining({ resource_type: 'image' }),
    );
    expect(cloudinary.delete).toHaveBeenCalledWith('admins/old');
  });

  it('rejects missing, spoofed, oversized, or multiple avatar files', async () => {
    const cookie = await login();
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', cookie)
      .expect(400);
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', cookie)
      .attach('avatar', Buffer.from('not an image'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', cookie)
      .attach('avatar', Buffer.alloc(AVATAR_MAX_BYTES + 1), 'large.png')
      .expect(413);
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', cookie)
      .attach('avatar', png, 'one.png')
      .attach('avatar', png, 'two.png')
      .expect(400);
    expect(cloudinary.upload).not.toHaveBeenCalled();
  });

  it('cleans up the new image if saving it to the database fails', async () => {
    record!.avatarPublicId = 'admins/old';
    prisma.admin.update.mockRejectedValueOnce(
      new Error('Database unavailable'),
    );
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', await login())
      .attach('avatar', png, 'avatar.png')
      .expect(500);
    expect(cloudinary.delete).toHaveBeenCalledWith('admins/new');
    expect(cloudinary.delete).not.toHaveBeenCalledWith('admins/old');
  });

  it('removes an avatar and makes subsequent removal a no-op', async () => {
    record!.avatarUrl = 'https://images.example/old.png';
    record!.avatarPublicId = 'admins/old';
    const cookie = await login();
    const response = await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', cookie)
      .expect(200);
    expect((response.body as AdminResponse).admin.avatarUrl).toBeNull();
    expect(record!.avatarPublicId).toBeNull();
    expect(cloudinary.delete).toHaveBeenCalledWith('admins/old');
    const again = await request(app.getHttpServer())
      .delete('/admin/avatar')
      .set('Cookie', cookie)
      .expect(200);
    expect((again.body as AdminResponse).message).toBe('No avatar to remove');
    expect(cloudinary.delete).toHaveBeenCalledTimes(1);
    expect(prisma.admin.update).toHaveBeenCalledTimes(1);
  });

  it('keeps the saved avatar when deleting the old Cloudinary image fails', async () => {
    record!.avatarPublicId = 'admins/old';
    cloudinary.delete.mockRejectedValueOnce(
      new Error('Cloudinary unavailable'),
    );
    await request(app.getHttpServer())
      .put('/admin/avatar')
      .set('Cookie', await login())
      .attach('avatar', png, 'avatar.png')
      .expect(200);
    expect(record!.avatarPublicId).toBe('admins/new');
  });
});
