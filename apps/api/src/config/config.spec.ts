import { cloudinaryConfig } from '@app/cloudinary';
import { databaseConfig } from '@app/prisma';
import { redisConfig } from '@app/redis';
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
        corsOrigins: '*',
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

    it('rejects an invalid NODE_ENV', () => {
      process.env = { NODE_ENV: 'staging' };
      expect(() => appConfig()).toThrow(/NODE_ENV/);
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
});
