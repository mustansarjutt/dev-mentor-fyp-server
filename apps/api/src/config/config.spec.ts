import { cloudinaryConfig } from '@app/cloudinary';
import { mailerConfig } from '@app/mailer';
import { databaseConfig } from '@app/prisma';
import { redisConfig } from '@app/redis';
import { authConfig } from '../auth/auth.config';
import { appConfig } from './app.config';

describe('config namespaces', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {};
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('app', () => {
    it('applies defaults', () => {
      expect(appConfig()).toEqual({
        env: 'development',
        isProduction: false,
        port: 3000,
        corsOrigins: ['http://localhost:3000'],
        frontendUrl: 'http://localhost:3000',
      });
    });

    it('parses port and a list of CORS origins', () => {
      process.env = {
        NODE_ENV: 'production',
        PORT: '8080',
        CORS_ORIGINS: 'https://a.dev, https://b.dev',
      };

      expect(appConfig()).toMatchObject({
        isProduction: true,
        port: 8080,
        corsOrigins: ['https://a.dev', 'https://b.dev'],
      });
    });

    it('strips the trailing slash from FRONTEND_URL', () => {
      process.env = { FRONTEND_URL: 'https://devmentor.app/' };
      expect(appConfig().frontendUrl).toBe('https://devmentor.app');
    });

    it('rejects a FRONTEND_URL without a protocol', () => {
      process.env = { FRONTEND_URL: 'devmentor.app' };
      expect(() => appConfig()).toThrow(/FRONTEND_URL/);
    });

    it('rejects a wildcard CORS origin', () => {
      process.env = { CORS_ORIGINS: '*' };
      expect(() => appConfig()).toThrow(/CORS_ORIGINS cannot contain \*/);
    });

    it('rejects an invalid NODE_ENV', () => {
      process.env = { NODE_ENV: 'staging' };
      expect(() => appConfig()).toThrow(/NODE_ENV/);
    });
  });

  describe('auth', () => {
    it('requires a long enough JWT_SECRET', () => {
      expect(() => authConfig()).toThrow(/JWT_SECRET/);

      process.env = { JWT_SECRET: 'too-short' };
      expect(() => authConfig()).toThrow(/at least 32 characters/);
    });

    it('defaults the token lifetime to one day', () => {
      process.env = { JWT_SECRET: 'x'.repeat(32) };

      expect(authConfig()).toEqual({
        jwtSecret: 'x'.repeat(32),
        jwtExpiresInSeconds: 86_400,
      });
    });
  });

  describe('database', () => {
    it('requires a postgres DATABASE_URL', () => {
      expect(() => databaseConfig()).toThrow(/DATABASE_URL/);

      process.env = { DATABASE_URL: 'mysql://localhost/db' };
      expect(() => databaseConfig()).toThrow(/postgresql:\/\//);
    });

    it('builds pool options', () => {
      process.env = {
        DATABASE_URL: 'postgresql://u:p@localhost:5431/db',
        DATABASE_POOL_MAX: '20',
      };

      expect(databaseConfig()).toMatchObject({
        url: 'postgresql://u:p@localhost:5431/db',
        pool: { max: 20 },
      });
    });
  });

  describe('redis', () => {
    it('requires REDIS_HOST and defaults the port', () => {
      expect(() => redisConfig()).toThrow(/REDIS_HOST/);

      process.env = { REDIS_HOST: 'localhost', REDIS_PASSWORD: '' };
      expect(redisConfig()).toEqual({
        host: 'localhost',
        port: 6379,
        password: undefined,
      });
    });
  });

  describe('cloudinary', () => {
    it('requires credentials', () => {
      expect(() => cloudinaryConfig()).toThrow(/CLOUDINARY_CLOUD_NAME/);
    });

    it('maps credentials and default folder', () => {
      process.env = {
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'key',
        CLOUDINARY_API_SECRET: 'secret',
      };

      expect(cloudinaryConfig()).toEqual({
        cloudName: 'demo',
        apiKey: 'key',
        apiSecret: 'secret',
        folder: 'dev-mentor',
      });
    });
  });

  describe('mailer', () => {
    it('requires host and sender', () => {
      expect(() => mailerConfig()).toThrow(/MAIL_HOST[\s\S]*MAIL_FROM/);
    });

    it('maps defaults and skips auth without credentials', () => {
      process.env = { MAIL_HOST: 'localhost', MAIL_FROM: 'no-reply@test.com' };

      expect(mailerConfig()).toEqual({
        host: 'localhost',
        port: 587,
        secure: false,
        auth: undefined,
        from: 'no-reply@test.com',
        appName: 'Dev Mentor',
        appUrl: undefined,
      });
    });

    it('uses implicit TLS on port 465 and passes credentials', () => {
      process.env = {
        MAIL_HOST: 'smtp.gmail.com',
        MAIL_PORT: '465',
        MAIL_USER: 'user',
        MAIL_PASSWORD: 'pass',
        MAIL_FROM: 'no-reply@test.com',
      };

      expect(mailerConfig()).toMatchObject({
        port: 465,
        secure: true,
        auth: { user: 'user', pass: 'pass' },
      });
    });
  });
});
