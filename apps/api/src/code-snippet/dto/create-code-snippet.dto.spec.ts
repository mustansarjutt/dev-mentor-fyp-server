import 'reflect-metadata';
import { Language } from '@app/prisma';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateCodeSnippetDto } from './create-code-snippet.dto';

describe('CreateCodeSnippetDto', () => {
  const ids = Array.from(
    { length: 6 },
    (_, index) => `c1f04ee2-d720-48b5-9cc2-b7584fcad40${index}`,
  );
  const body = {
    title: 'Find duplicates',
    language: Language.TYPESCRIPT,
    code: '  const values = [1, 1];\n',
    description: 'Review this implementation',
    tagIds: [ids[0]],
  };
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function transform(overrides: Record<string, unknown>) {
    return pipe.transform(
      { ...body, ...overrides },
      { type: 'body', metatype: CreateCodeSnippetDto },
    ) as Promise<CreateCodeSnippetDto>;
  }

  it.each([{ tagIds: [] }, { tagIds: ids.slice(0, 5) }])(
    'accepts up to five selected IDs (%p)',
    async ({ tagIds }) => {
      const result = await transform({ tagIds });

      expect(result.tagIds).toEqual(tagIds);
      expect(result.code).toBe(body.code);
    },
  );

  it('trims and lowercases UUIDs before validation and database lookup', async () => {
    const result = await transform({ tagIds: [` ${ids[0].toUpperCase()} `] });

    expect(result.tagIds).toEqual([ids[0]]);
  });

  it('continues to accept a JSON-encoded array of IDs', async () => {
    const result = await transform({
      tagIds: JSON.stringify([` ${ids[0].toUpperCase()} `, ids[1]]),
    });

    expect(result.tagIds).toEqual([ids[0], ids[1]]);
  });

  it.each([
    { tagIds: undefined },
    { tagIds: null },
    { tagIds: '' },
    { tagIds: {} },
    { tagIds: { 0: ids[0], length: 1 } },
    { tagIds: ids[0] },
    { tagIds: '{invalid-json' },
    { tagIds: '{}' },
    { tagIds: JSON.stringify(ids[0]) },
    { tagIds: ['react'] },
    { tagIds: [''] },
    { tagIds: [42] },
    { tagIds: [null] },
    { tagIds: [{}] },
    { tagIds: [[ids[0]]] },
    { tagIds: [ids[0], ids[0]] },
    { tagIds: [ids[0], ` ${ids[0].toUpperCase()} `] },
    { tagIds: JSON.stringify([ids[0], ids[0]]) },
    { tagIds: ids },
    { tagIds: ['c1f04ee2-d720-18b5-9cc2-b7584fcad400'] },
  ])('rejects invalid tag selections (%p)', async (input) => {
    await expect(transform(input)).rejects.toThrow(BadRequestException);
  });

  it('rejects the old tag-name field', async () => {
    await expect(transform({ tags: ['react'] })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a client-supplied status', async () => {
    await expect(transform({ status: 'COMPLETED' })).rejects.toThrow(
      BadRequestException,
    );
  });
});
