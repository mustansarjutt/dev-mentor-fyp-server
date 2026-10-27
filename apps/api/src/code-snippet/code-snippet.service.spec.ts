import {
  Language,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
} from '@app/prisma';
import { BadRequestException } from '@nestjs/common';
import { CodeSnippetService } from './code-snippet.service';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';

describe('CodeSnippetService', () => {
  const tagIds = [
    'c1f04ee2-d720-48b5-9cc2-b7584fcad401',
    'c1f04ee2-d720-48b5-9cc2-b7584fcad402',
  ];
  const prisma = {
    tag: {
      findMany: jest.fn<Promise<{ id: string }[]>, [Prisma.TagFindManyArgs]>(),
    },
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
    tagIds,
  };
  const tags = [
    { id: tagIds[0], name: 'React', slug: 'react' },
    { id: tagIds[1], name: 'Async/Await', slug: 'async-await' },
  ];
  const savedSnippet = {
    id: 's1',
    title: dto.title,
    language: dto.language,
    code: dto.code,
    description: dto.description,
    authorId: 'u1',
    status: SnippetStatus.PENDING_AI,
    submittedAt: new Date('2026-10-27T10:00:00Z'),
    tags: tags.map((tag) => ({ source: TagSource.USER, tag })),
  };

  function databaseError(code: string) {
    return new Prisma.PrismaClientKnownRequestError('Database error', {
      code,
      clientVersion: 'test',
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tag.findMany.mockResolvedValue(tagIds.map((id) => ({ id })));
    prisma.codeSnippet.create.mockResolvedValue(savedSnippet);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the authenticated author and server-controlled submission state', async () => {
    const now = new Date('2026-10-27T10:00:00Z');
    jest.useFakeTimers({ now });

    const result = await service.createCodeSnippet('u1', {
      ...dto,
      ...{
        authorId: 'another-user',
        assignedMentorId: 'another-user',
        status: SnippetStatus.COMPLETED,
        submittedAt: new Date(0),
      },
    });

    const { data } = prisma.codeSnippet.create.mock.calls[0][0];
    expect(data).toMatchObject({
      authorId: 'u1',
      code: dto.code,
      status: SnippetStatus.PENDING_AI,
      submittedAt: now,
    });
    expect(data).not.toHaveProperty('assignedMentorId');
    expect(data).not.toHaveProperty('tagIds');
    expect(result.snippet).toMatchObject({
      id: 's1',
      tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
    });
  });

  it('checks the selected IDs in one query and only connects existing tags', async () => {
    await service.createCodeSnippet('u1', dto);

    expect(prisma.tag.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.tag.findMany).toHaveBeenCalledWith({
      where: { id: { in: tagIds } },
      select: { id: true },
    });
    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
      create: tagIds.map((id) => ({
        source: TagSource.USER,
        tag: { connect: { id } },
      })),
    });
  });

  it('accepts an empty selection without querying tags', async () => {
    prisma.codeSnippet.create.mockResolvedValue({ ...savedSnippet, tags: [] });

    const result = await service.createCodeSnippet('u1', {
      ...dto,
      tagIds: [],
    });

    expect(prisma.tag.findMany).not.toHaveBeenCalled();
    expect(prisma.codeSnippet.create.mock.calls[0][0].data.tags).toEqual({
      create: [],
    });
    expect(result.snippet.tags).toEqual([]);
  });

  it.each([{ existingTags: [] }, { existingTags: [{ id: tagIds[0] }] }])(
    'rejects missing selected tags before creating a snippet (%p)',
    async ({ existingTags }) => {
      prisma.tag.findMany.mockResolvedValue(existingTags);

      await expect(service.createCodeSnippet('u1', dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
    },
  );

  it('accepts tag lookup results in a different order', async () => {
    prisma.tag.findMany.mockResolvedValue(
      [...tagIds].reverse().map((id) => ({ id })),
    );

    await expect(service.createCodeSnippet('u1', dto)).resolves.toMatchObject({
      snippet: { id: 's1' },
    });
  });

  it.each(['P2025', 'P2018'])(
    'returns a validation error if a selected tag disappears during creation (%s)',
    async (code) => {
      prisma.codeSnippet.create.mockRejectedValue(databaseError(code));

      await expect(service.createCodeSnippet('u1', dto)).rejects.toThrow(
        'One or more selected tags no longer exist',
      );
      expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
    },
  );

  it('propagates lookup failures without creating a snippet', async () => {
    const error = new Error('Database unavailable');
    prisma.tag.findMany.mockRejectedValue(error);

    await expect(service.createCodeSnippet('u1', dto)).rejects.toBe(error);
    expect(prisma.codeSnippet.create).not.toHaveBeenCalled();
  });

  it.each([
    new Error('Database unavailable'),
    databaseError('P2002'),
    databaseError('P2003'),
  ])(
    'propagates unrelated write failures without retrying (%p)',
    async (error) => {
      prisma.codeSnippet.create.mockRejectedValue(error);

      await expect(service.createCodeSnippet('u1', dto)).rejects.toBe(error);
      expect(prisma.codeSnippet.create).toHaveBeenCalledTimes(1);
    },
  );
});
