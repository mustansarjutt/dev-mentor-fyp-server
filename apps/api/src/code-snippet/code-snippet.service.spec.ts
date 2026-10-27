import {
  Language,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
} from '@app/prisma';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';

describe('CodeSnippetService', () => {
  const prisma = {
    codeSnippet: {
      create: jest.fn<Promise<unknown>, [Prisma.CodeSnippetCreateArgs]>(),
    },
  };
  const service = new CodeSnippetService(prisma as unknown as PrismaService);
  const dto: CreateCodeSnippetDto = {
    title: 'Find duplicates',
    language: Language.TYPESCRIPT,
    code: '  const values = [1, 1];\n',
    description: 'Review this implementation',
    status: SnippetStatus.DRAFT,
    tags: ['react'],
  };
  const savedSnippet = {
    id: 's1',
    ...dto,
    authorId: 'u1',
    submittedAt: null,
    tags: [
      {
        source: TagSource.USER,
        tag: { id: 't1', name: 'react', slug: 'react' },
      },
    ],
  };

  function uniqueConflict() {
    return new Prisma.PrismaClientKnownRequestError('Tag already exists', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['slug'] },
    });
  }

  beforeEach(() => {
    prisma.codeSnippet.create.mockReset();
    prisma.codeSnippet.create.mockResolvedValue(savedSnippet);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the authenticated author, preserves code, and returns flattened tags', async () => {
    const result = await service.createCodeSnippet('u1', {
      ...dto,
      ...{ authorId: 'another-user', assignedMentorId: 'another-user' },
    });

    const { data } = prisma.codeSnippet.create.mock.calls[0][0];
    expect(data).toMatchObject({
      authorId: 'u1',
      code: dto.code,
      status: SnippetStatus.DRAFT,
      submittedAt: null,
    });
    expect(data).not.toHaveProperty('assignedMentorId');
    expect(result.snippet).toMatchObject({
      id: 's1',
      tags: [
        { id: 't1', name: 'react', slug: 'react', source: TagSource.USER },
      ],
    });
  });

  it.each([undefined, [], null, ''])(
    'allows absent tags (%p)',
    async (tags) => {
      prisma.codeSnippet.create.mockResolvedValue({
        ...savedSnippet,
        tags: [],
      });
      const input = Object.assign(new CreateCodeSnippetDto(), dto, { tags });

      const result = await service.createCodeSnippet('u1', input);

      expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
        create: [],
      });
      expect(result.snippet.tags).toEqual([]);
    },
  );

  it('normalizes and deduplicates tag identities before creating USER links', async () => {
    await service.createCodeSnippet('u1', {
      ...dto,
      tags: [' React ', 'react', 'Data   Structures', 'data-structures'],
    });

    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
      create: [
        {
          source: TagSource.USER,
          tag: {
            connectOrCreate: {
              where: { slug: 'react' },
              create: { name: 'react', slug: 'react' },
            },
          },
        },
        {
          source: TagSource.USER,
          tag: {
            connectOrCreate: {
              where: { slug: 'data-structures' },
              create: { name: 'data structures', slug: 'data-structures' },
            },
          },
        },
      ],
    });
  });

  it('keeps punctuation-sensitive language tags distinct', async () => {
    await service.createCodeSnippet('u1', { ...dto, tags: ['C', 'C++', 'C#'] });

    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toMatchObject({
      create: ['c', 'c++', 'c#'].map((slug) => ({
        tag: { connectOrCreate: { where: { slug } } },
      })),
    });
  });

  it('sets submittedAt when creating a snippet pending AI review', async () => {
    const now = new Date('2026-10-26T10:00:00Z');
    jest.useFakeTimers({ now });

    await service.createCodeSnippet('u1', {
      ...dto,
      status: SnippetStatus.PENDING_AI,
    });

    expect(prisma.codeSnippet.create.mock.calls[0][0].data).toMatchObject({
      status: SnippetStatus.PENDING_AI,
      submittedAt: now,
    });
  });

  it.each([
    SnippetStatus.AWAITING_MENTOR,
    SnippetStatus.UNDER_REVIEW,
    SnippetStatus.COMPLETED,
    SnippetStatus.REJECTED,
  ])('rejects creating a snippet in the %s state', async (status) => {
    await expect(
      service.createCodeSnippet('u1', { ...dto, status }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
  });

  it.each([
    { tags: 'react' },
    { tags: [42] },
    { tags: ['   '] },
    { tags: ['a'.repeat(41)] },
    { tags: ['a', 'b', 'c', 'd', 'e', 'f'] },
    { tags: ['\u0130'.repeat(40)] },
  ])(
    'rejects invalid normalized tags before writing (%p)',
    async ({ tags }) => {
      const input = Object.assign(new CreateCodeSnippetDto(), dto, { tags });

      await expect(service.createCodeSnippet('u1', input)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
    },
  );

  it('retries tag creation conflicts and returns the successful result', async () => {
    prisma.codeSnippet.create
      .mockRejectedValueOnce(uniqueConflict())
      .mockRejectedValueOnce(uniqueConflict());

    await expect(service.createCodeSnippet('u1', dto)).resolves.toMatchObject({
      snippet: { id: 's1' },
    });
    expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(3);
  });

  it('stops retrying after three conflicts', async () => {
    prisma.codeSnippet.create.mockRejectedValue(uniqueConflict());

    await expect(service.createCodeSnippet('u1', dto)).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(3);
  });

  it('propagates unrelated database errors without retrying', async () => {
    const error = new Error('Database unavailable');
    prisma.codeSnippet.create.mockRejectedValue(error);

    await expect(service.createCodeSnippet('u1', dto)).rejects.toBe(error);
    expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
  });

  it('does not treat unique failures on tagless snippets as tag conflicts', async () => {
    const error = uniqueConflict();
    prisma.codeSnippet.create.mockRejectedValue(error);

    await expect(
      service.createCodeSnippet('u1', { ...dto, tags: [] }),
    ).rejects.toBe(error);
    expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
  });
});
