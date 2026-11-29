import 'reflect-metadata';
import { Language } from '@app/prisma';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { GetMentorSnippetsQueryDto } from './get-mentor-snippets-query.dto';

describe('GetMentorSnippetsQueryDto', () => {
  const validTagId = 'c1f04ee2-d720-48b5-9cc2-b7584fcad401';
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function transform(query: Record<string, unknown>) {
    return pipe.transform(query, {
      type: 'query',
      metatype: GetMentorSnippetsQueryDto,
    }) as Promise<GetMentorSnippetsQueryDto>;
  }

  it('accepts an empty query', async () => {
    const result = await transform({});

    expect(result).toEqual({
      page: undefined,
      limit: undefined,
      language: undefined,
      tagId: undefined,
    });
  });

  it('parses and normalizes valid pagination, language, and tagId filters', async () => {
    const result = await transform({
      page: '2',
      limit: '25',
      language: ' typescript ',
      tagId: ` ${validTagId.toUpperCase()} `,
    });

    expect(result).toEqual({
      page: 2,
      limit: 25,
      language: Language.TYPESCRIPT,
      tagId: validTagId,
    });
  });

  it('treats blank language and tagId query params as unset', async () => {
    const result = await transform({
      language: '   ',
      tagId: '',
    });

    expect(result.language).toBeUndefined();
    expect(result.tagId).toBeUndefined();
  });

  it.each([
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: '100001' },
    { page: 'abc' },
    { limit: '0' },
    { limit: '101' },
    { limit: '2.5' },
    { language: 'ruby' },
    { language: ['typescript', 'python'] },
    { tagId: 'not-a-uuid' },
    { tagId: 'c1f04ee2-d720-18b5-9cc2-b7584fcad401' },
    { tagId: [validTagId] },
    { status: 'COMPLETED' },
  ])('rejects invalid query params (%p)', async (query) => {
    await expect(transform(query)).rejects.toThrow(BadRequestException);
  });
});
