import { RedisService } from '@app/redis';
import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
  OtpPurpose,
} from './auth.constants';
import { OtpService } from './otp.service';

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
    incr: jest.fn((key: string) => {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, String(next));
      return Promise.resolve(next);
    }),
    expire: jest.fn((key: string, ttl: number) => {
      ttls.set(key, ttl);
      return Promise.resolve();
    }),
    getdel: jest.fn((key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return Promise.resolve(value);
    }),
  };

  return { redis, store, ttls };
}

describe('OtpService', () => {
  const email = 'user@test.com';
  const purpose = OtpPurpose.Register;
  let service: OtpService;
  let fake: ReturnType<typeof createFakeRedis>;

  beforeEach(async () => {
    fake = createFakeRedis();

    const moduleRef = await Test.createTestingModule({
      providers: [OtpService, { provide: RedisService, useValue: fake.redis }],
    }).compile();

    service = moduleRef.get(OtpService);
  });

  const wrongOtp = (otp: string) => (otp === '000000' ? '111111' : '000000');

  it('issues a 6 digit code and caches only its hash with a TTL', async () => {
    const otp = await service.issue(purpose, email, { name: 'Ali' });

    expect(otp).toMatch(/^\d{6}$/);
    const raw = fake.store.get(`otp:${purpose}:${email}`)!;
    expect(raw).not.toContain(otp);
    expect(JSON.parse(raw)).toMatchObject({ payload: { name: 'Ali' } });
    expect(fake.ttls.get(`otp:${purpose}:${email}`)).toBe(OTP_TTL_SECONDS);
  });

  it('returns null while the resend cooldown is active', async () => {
    await service.issue(purpose, email, {});

    await expect(service.issue(purpose, email, {})).resolves.toBeNull();
  });

  it('returns the payload for a correct code and consumes it', async () => {
    const otp = (await service.issue(purpose, email, { name: 'Ali' }))!;

    await expect(service.verify(purpose, email, otp)).resolves.toEqual({
      name: 'Ali',
    });
    await expect(service.verify(purpose, email, otp)).rejects.toThrow(
      'Invalid or expired OTP',
    );
  });

  it('keeps purposes separate', async () => {
    const otp = (await service.issue(OtpPurpose.Register, email, {}))!;

    await expect(
      service.verify(OtpPurpose.ResetPassword, email, otp),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a wrong code without consuming the real one', async () => {
    const otp = (await service.issue(purpose, email, { ok: true }))!;

    await expect(service.verify(purpose, email, wrongOtp(otp))).rejects.toThrow(
      'Invalid or expired OTP',
    );
    await expect(service.verify(purpose, email, otp)).resolves.toEqual({
      ok: true,
    });
  });

  it('discards the code after too many wrong attempts', async () => {
    const otp = (await service.issue(purpose, email, {}))!;

    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
      await expect(
        service.verify(purpose, email, wrongOtp(otp)),
      ).rejects.toThrow('Invalid or expired OTP');
    }
    await expect(service.verify(purpose, email, wrongOtp(otp))).rejects.toThrow(
      /Too many incorrect attempts/,
    );

    await expect(service.verify(purpose, email, otp)).rejects.toThrow(
      'Invalid or expired OTP',
    );
    // Revoking also clears the cooldown so a new code can be requested.
    await expect(service.issue(purpose, email, {})).resolves.toMatch(/^\d{6}$/);
  });
});
