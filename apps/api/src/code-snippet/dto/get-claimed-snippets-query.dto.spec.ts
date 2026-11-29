import 'reflect-metadata';
import { SnippetStatus } from '@app/prisma';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { GetClaimedSnippetsQueryDto } from './get-claimed-snippets-query.dto';

describe('GetClaimedSnippetsQueryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function transform(query: Record<string, unknown>) {
    return pipe.transform(query, {
      type: 'query',
      metatype: GetClaimedSnippetsQueryDto,
    }) as Promise<GetClaimedSnippetsQueryDto>;
  }

  it('accepts an empty query', async () => {
    const result = await transform({});

    expect(result).toEqual({
      page: undefined,
      limit: undefined,
      status: undefined,
    });
  });

  it.each([
    [' under_review ', SnippetStatus.UNDER_REVIEW],
    ['completed', SnippetStatus.COMPLETED],
  ])(
    'parses pagination and normalizes status %s',
    async (rawStatus, expected) => {
      const result = await transform({
        page: '2',
        limit: '20',
        status: rawStatus,
      });

      expect(result).toEqual({
        page: 2,
        limit: 20,
        status: expected,
      });
    },
  );

  it('treats a blank status query param as unset', async () => {
    const result = await transform({ status: '   ' });

    expect(result.status).toBeUndefined();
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
    { status: 'DRAFT' },
    { status: 'PENDING_AI' },
    { status: 'AWAITING_MENTOR' },
    { status: 'REJECTED' },
    { status: 'UNKNOWN' },
    { status: ['UNDER_REVIEW', 'COMPLETED'] },
    { extra: '1' },
  ])('rejects invalid query params (%p)', async (query) => {
    await expect(transform(query)).rejects.toThrow(BadRequestException);
  });
});
