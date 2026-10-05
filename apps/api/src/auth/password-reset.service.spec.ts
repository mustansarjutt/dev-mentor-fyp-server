import { RedisService } from '@app/redis';
import { Test } from '@nestjs/testing';
import { PASSWORD_RESET_TTL_SECONDS } from './auth.constants';
import { PasswordResetService } from './password-reset.service';

function createFakeRedis() {
  const store = new Map<string, string>();
  const ttls = new Map<string, number>();

  const redis = {
    set: jest.fn((key: string, value: string, ttl?: number) => {
      store.set(key, value);
      if (ttl) ttls.set(key, ttl);
      return Promise.resolve();
    }),
    setIfNotExists: jest.fn((key: string, value: string, ttl: number) => {
      if (store.has(key)) return Promise.resolve(false);
      store.set(key, value);
      ttls.set(key, ttl);
      return Promise.resolve(true);
    }),
    get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    del: jest.fn((...keys: string[]) =>
      Promise.resolve(keys.filter((key) => store.delete(key)).length),
    ),
    getdel: jest.fn((key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return Promise.resolve(value);
    }),
  };

  return { redis, store, ttls };
}

describe('PasswordResetService', () => {
  const userId = 'u1';
  let service: PasswordResetService;
  let fake: ReturnType<typeof createFakeRedis>;

  beforeEach(async () => {
    fake = createFakeRedis();

    const moduleRef = await Test.createTestingModule({
      providers: [
        PasswordResetService,
        { provide: RedisService, useValue: fake.redis },
      ],
    }).compile();

    service = moduleRef.get(PasswordResetService);
  });

  const clearCooldown = () =>
    fake.store.delete(`password-reset:user:${userId}:cooldown`);

  it('issues a url-safe token and caches only its hash with a TTL', async () => {
    const token = (await service.issue(userId))!;

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const tokenKeys = [...fake.store.keys()].filter((key) =>
      key.startsWith('password-reset:token:'),
    );
    expect(tokenKeys).toHaveLength(1);
    expect(tokenKeys[0]).not.toContain(token);
    expect(fake.store.get(tokenKeys[0])).toBe(userId);
    expect(fake.ttls.get(tokenKeys[0])).toBe(PASSWORD_RESET_TTL_SECONDS);
  });

  it('returns null while the resend cooldown is active', async () => {
    await service.issue(userId);

    await expect(service.issue(userId)).resolves.toBeNull();
  });

  it('returns the user id for a valid token and consumes it', async () => {
    const token = (await service.issue(userId))!;

    await expect(service.consume(token)).resolves.toBe(userId);
    await expect(service.consume(token)).rejects.toThrow(
      'Invalid or expired password reset link',
    );
  });

  it('rejects an unknown token', async () => {
    await service.issue(userId);

    await expect(service.consume('not-a-real-token')).rejects.toThrow(
      'Invalid or expired password reset link',
    );
  });

  it('invalidates the previous link when a new one is issued', async () => {
    const first = (await service.issue(userId))!;
    clearCooldown();
    const second = (await service.issue(userId))!;

    await expect(service.consume(first)).rejects.toThrow(
      'Invalid or expired password reset link',
    );
    await expect(service.consume(second)).resolves.toBe(userId);
  });

  it('revoking discards the link and clears the cooldown', async () => {
    const token = (await service.issue(userId))!;

    await service.revoke(userId);

    await expect(service.consume(token)).rejects.toThrow(
      'Invalid or expired password reset link',
    );
    await expect(service.issue(userId)).resolves.toEqual(expect.any(String));
  });
});
