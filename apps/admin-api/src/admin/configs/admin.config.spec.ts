import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { adminConfig } from '../../config';
import { adminAuthConfig } from './admin-auth.config';
import { adminSeedConfig } from './admin-seed.config';
import { AdminSeedGuard } from '../guards';

describe('admin configuration', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    process.env = {};
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it('uses a separate port, cookie environment, and CORS origins', () => {
    expect(adminConfig()).toEqual({
      port: 3001,
      isProduction: false,
      corsOrigins: ['http://localhost:5173'],
    });
    process.env = {
      ADMIN_PORT: '4001',
      NODE_ENV: 'production',
      ADMIN_CORS_ORIGINS:
        'https://admin.example.com, https://other.example.com',
    };
    expect(adminConfig()).toEqual({
      port: 4001,
      isProduction: true,
      corsOrigins: ['https://admin.example.com', 'https://other.example.com'],
    });
    process.env.ADMIN_CORS_ORIGINS = '*';
    expect(() => adminConfig()).toThrow(/ADMIN_CORS_ORIGINS/);
  });

  it('requires an admin JWT secret and preserves the configured 15-minute default', () => {
    expect(() => adminAuthConfig()).toThrow(/ADMIN_JWT_SECRET/);
    process.env.ADMIN_JWT_SECRET = 'x'.repeat(32);
    expect(adminAuthConfig()).toEqual({
      jwtSecret: 'x'.repeat(32),
      jwtExpiresInSeconds: 900,
    });
    process.env.ADMIN_JWT_SECRET_EXPIRES_IN = '60';
    expect(adminAuthConfig().jwtExpiresInSeconds).toBe(60);
    process.env.ADMIN_JWT_SECRET_EXPIRES_IN = '0';
    expect(() => adminAuthConfig()).toThrow(/ADMIN_JWT_SECRET_EXPIRES_IN/);
  });

  it('disables seeding when its key is absent or empty without requiring seed credentials', () => {
    expect(adminSeedConfig().credentials).toBeNull();
    process.env.ADMIN_SEED_KEY = '';
    expect(adminSeedConfig().credentials).toBeNull();
    expect(() =>
      new AdminSeedGuard({ credentials: null }).canActivate(
        {} as ExecutionContext,
      ),
    ).toThrow(ForbiddenException);
  });

  it('validates seed details only when seeding is enabled', () => {
    process.env.ADMIN_SEED_KEY = 's'.repeat(32);
    expect(() => adminSeedConfig()).toThrow(/ADMIN_SEED_FIRST_NAME/);
    process.env = {
      ADMIN_SEED_KEY: 's'.repeat(32),
      ADMIN_SEED_FIRST_NAME: '  Site  ',
      ADMIN_SEED_LAST_NAME: ' Admin ',
      ADMIN_SEED_EMAIL: '  ADMIN@EXAMPLE.COM ',
      ADMIN_SEED_PASSWORD: 'Admin#12345',
    };
    expect(adminSeedConfig().credentials).toEqual({
      key: 's'.repeat(32),
      firstName: 'Site',
      lastName: 'Admin',
      email: 'admin@example.com',
      password: 'Admin#12345',
    });
    process.env.ADMIN_SEED_PASSWORD = 'weak';
    expect(() => adminSeedConfig()).toThrow(/Password must/);
    process.env.ADMIN_SEED_PASSWORD = `Aa1#${'é'.repeat(35)}`;
    expect(() => adminSeedConfig()).toThrow(/72 bytes/);
  });
});
