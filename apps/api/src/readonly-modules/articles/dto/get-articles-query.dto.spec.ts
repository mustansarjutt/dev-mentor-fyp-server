import {
  BadRequestException,
  ValidationPipe,
  type ArgumentMetadata,
} from '@nestjs/common';
import { GetArticlesQueryDto } from './get-articles-query.dto';

describe('GetArticlesQueryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const metadata: ArgumentMetadata = {
    type: 'query',
    metatype: GetArticlesQueryDto,
  };
  const validate = (query: object) =>
    pipe.transform(query, metadata) as Promise<GetArticlesQueryDto>;

  it('applies pagination defaults and drops a blank search', async () => {
    await expect(validate({ search: '   ' })).resolves.toEqual({
      page: 1,
      limit: 10,
    });
  });

  it.each([
    ['false', false],
    ['true', true],
  ])('parses featured=%s as %p', async (featured, expected) => {
    await expect(validate({ featured })).resolves.toMatchObject({
      featured: expected,
    });
  });

  it('trims the search term and parses pagination', async () => {
    await expect(
      validate({ search: '  gpt  ', page: '2', limit: '5' }),
    ).resolves.toMatchObject({ search: 'gpt', page: 2, limit: 5 });
  });

  it.each([
    { featured: 'maybe' },
    { tagId: 'not-a-uuid' },
    { limit: '101' },
    { page: '0' },
    { search: 'a'.repeat(101) },
    { status: 'DRAFT' },
  ])('rejects %p', async (query) => {
    await expect(validate(query)).rejects.toBeInstanceOf(BadRequestException);
  });
});
