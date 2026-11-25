import {
  Language,
  MentorApprovalStatus,
  Prisma,
  PrismaService,
  SnippetStatus,
  TagSource,
} from '@app/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MAX_ACTIVE_MENTOR_CLAIMS } from './code-snippet.constants';
import { claimedSnippetInclude } from './code-snippet.select';
import { CodeSnippetService } from './code-snippet.service';
import { CreateCodeSnippetDto } from './dto/create-code-snippet.dto';

describe('CodeSnippetService', () => {
  const tagIds = [
    'c1f04ee2-d720-48b5-9cc2-b7584fcad401',
    'c1f04ee2-d720-48b5-9cc2-b7584fcad402',
  ];
  const prisma = {
    $transaction: jest.fn(),
    tag: {
      findMany: jest.fn<Promise<{ id: string }[]>, [Prisma.TagFindManyArgs]>(),
    },
    mentorProfile: {
      findUnique: jest.fn<
        Promise<{ approvalStatus: MentorApprovalStatus } | null>,
        [Prisma.MentorProfileFindUniqueArgs]
      >(),
    },
    codeSnippet: {
      create: jest.fn<Promise<unknown>, [Prisma.CodeSnippetCreateArgs]>(),
      count: jest.fn<Promise<number>, [Prisma.CodeSnippetCountArgs]>(),
      updateMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.CodeSnippetUpdateManyArgs]
      >(),
      deleteMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.CodeSnippetDeleteManyArgs]
      >(),
      findFirst: jest.fn<
        Promise<{ status: SnippetStatus } | null>,
        [Prisma.CodeSnippetFindFirstArgs]
      >(),
      findUnique: jest.fn<
        Promise<{
          status: SnippetStatus;
          authorId?: string;
          assignedMentorId: string | null;
        } | null>,
        [Prisma.CodeSnippetFindUniqueArgs]
      >(),
      findUniqueOrThrow: jest.fn<
        Promise<unknown>,
        [Prisma.CodeSnippetFindUniqueOrThrowArgs]
      >(),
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
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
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
    expect(result.data).toMatchObject({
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
    expect(result.data.tags).toEqual([]);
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
      data: { id: 's1' },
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

  describe('deleteCodeSnippet', () => {
    it('atomically deletes a snippet owned by the user when in a deletable status', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.deleteCodeSnippet('u1', 's1')).resolves.toEqual({
        message: 'Code snippet deleted successfully',
      });

      expect(prisma.codeSnippet.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 's1',
          authorId: 'u1',
          status: {
            in: [
              SnippetStatus.DRAFT,
              SnippetStatus.PENDING_AI,
              SnippetStatus.AWAITING_MENTOR,
              SnippetStatus.REJECTED,
            ],
          },
        },
      });
      expect(prisma.codeSnippet.findFirst).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when snippet does not exist or belongs to another user', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue(null);

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new NotFoundException(
          'Snippet not found or you are not allowed to delete it',
        ),
      );
      expect(prisma.codeSnippet.findFirst).toHaveBeenCalledWith({
        where: { id: 's1', authorId: 'u1' },
        select: { status: true },
      });
    });

    it('throws ConflictException when snippet is under review', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
      });

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new ConflictException(
          'Cannot delete a snippet while it is under review',
        ),
      );
    });

    it('throws ConflictException when snippet is completed', async () => {
      prisma.codeSnippet.deleteMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findFirst.mockResolvedValue({
        status: SnippetStatus.COMPLETED,
      });

      await expect(service.deleteCodeSnippet('u1', 's1')).rejects.toThrow(
        new ConflictException('Cannot delete a completed snippet'),
      );
    });
  });

  describe('claimSnippet', () => {
    const mentorId = 'mentor-1';
    const snippetId = 's1';
    const claimedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.UNDER_REVIEW,
      assignedMentorId: mentorId,
      claimedAt: new Date('2026-10-27T11:00:00Z'),
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
    };

    beforeEach(() => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.APPROVED,
      });
      prisma.codeSnippet.count.mockResolvedValue(0);
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
      prisma.codeSnippet.findUniqueOrThrow.mockResolvedValue(claimedSnippet);
    });

    it('atomically claims an awaiting snippet for an approved mentor', async () => {
      const now = new Date('2026-10-27T11:00:00Z');
      jest.useFakeTimers({ now });

      const result = await service.claimSnippet(mentorId, snippetId);

      expect(prisma.mentorProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: mentorId },
        select: { approvalStatus: true },
      });
      expect(prisma.codeSnippet.count).toHaveBeenCalledWith({
        where: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
      });
      expect(prisma.codeSnippet.updateMany).toHaveBeenCalledWith({
        where: {
          id: snippetId,
          status: SnippetStatus.AWAITING_MENTOR,
          assignedMentorId: null,
          authorId: { not: mentorId },
        },
        data: {
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
          claimedAt: now,
        },
      });
      expect(prisma.codeSnippet.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet claimed successfully',
        data: {
          ...claimedSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
        },
      });
    });

    it('rejects a mentor who has not submitted a mentor application', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue(null);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Submit your mentor application before claiming snippets',
        ),
      );
      expect(prisma.codeSnippet.count).not.toHaveBeenCalled();
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application is still pending', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.PENDING,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application must be approved before claiming snippets',
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor whose application was rejected', async () => {
      prisma.mentorProfile.findUnique.mockResolvedValue({
        approvalStatus: MentorApprovalStatus.REJECTED,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException(
          'Your mentor application was rejected and you cannot claim snippets',
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a mentor who reached the active claim limit', async () => {
      prisma.codeSnippet.count.mockResolvedValue(MAX_ACTIVE_MENTOR_CLAIMS);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException(
          `You can only have up to ${MAX_ACTIVE_MENTOR_CLAIMS} active snippets under review at a time`,
        ),
      );
      expect(prisma.codeSnippet.updateMany).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when snippet does not exist', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue(null);

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new NotFoundException('Code snippet not found'),
      );
      expect(prisma.codeSnippet.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it('rejects claiming own code snippet', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.AWAITING_MENTOR,
        authorId: mentorId,
        assignedMentorId: null,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ForbiddenException('You cannot claim your own code snippet'),
      );
    });

    it('throws ConflictException when already claimed by the same mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
        authorId: 'u1',
        assignedMentorId: mentorId,
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException('You have already claimed this code snippet'),
      );
    });

    it('throws ConflictException when already claimed by another mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.UNDER_REVIEW,
        authorId: 'u1',
        assignedMentorId: 'other-mentor',
      });

      await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException(
          'Code snippet is already claimed by another mentor',
        ),
      );
    });

    it.each([
      SnippetStatus.DRAFT,
      SnippetStatus.PENDING_AI,
      SnippetStatus.COMPLETED,
      SnippetStatus.REJECTED,
    ])(
      'throws ConflictException when snippet is in %s status',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          authorId: 'u1',
          assignedMentorId: null,
        });

        await expect(service.claimSnippet(mentorId, snippetId)).rejects.toThrow(
          new ConflictException(
            'Code snippet is not available for mentor review',
          ),
        );
      },
    );
  });

  describe('unclaimSnippet', () => {
    const mentorId = 'mentor-1';
    const snippetId = 's1';
    const unclaimedSnippet = {
      ...savedSnippet,
      status: SnippetStatus.AWAITING_MENTOR,
      assignedMentorId: null,
      claimedAt: null,
      author: {
        id: 'u1',
        firstName: 'Ali',
        lastName: 'Khan',
        avatarUrl: null,
      },
    };

    beforeEach(() => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 1 });
      prisma.codeSnippet.findUniqueOrThrow.mockResolvedValue(unclaimedSnippet);
    });

    it('atomically releases an under-review snippet assigned to the mentor', async () => {
      const result = await service.unclaimSnippet(mentorId, snippetId);

      expect(prisma.codeSnippet.updateMany).toHaveBeenCalledWith({
        where: {
          id: snippetId,
          assignedMentorId: mentorId,
          status: SnippetStatus.UNDER_REVIEW,
        },
        data: {
          assignedMentorId: null,
          status: SnippetStatus.AWAITING_MENTOR,
          claimedAt: null,
        },
      });
      expect(prisma.codeSnippet.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: snippetId },
        include: claimedSnippetInclude,
      });
      expect(result).toEqual({
        message: 'Code snippet unclaimed successfully',
        data: {
          ...unclaimedSnippet,
          tags: tags.map((tag) => ({ ...tag, source: TagSource.USER })),
        },
      });
    });

    it('throws NotFoundException when snippet does not exist', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue(null);

      await expect(service.unclaimSnippet(mentorId, snippetId)).rejects.toThrow(
        new NotFoundException('Code snippet not found'),
      );
      expect(prisma.codeSnippet.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it.each([SnippetStatus.UNDER_REVIEW, SnippetStatus.COMPLETED])(
      'throws ForbiddenException when snippet (%s) is assigned to another mentor',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          assignedMentorId: 'other-mentor',
        });

        await expect(
          service.unclaimSnippet(mentorId, snippetId),
        ).rejects.toThrow(
          new ForbiddenException(
            'You can only unclaim a code snippet assigned to you',
          ),
        );
      },
    );

    it('throws ConflictException when snippet is already completed by the mentor', async () => {
      prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
      prisma.codeSnippet.findUnique.mockResolvedValue({
        status: SnippetStatus.COMPLETED,
        assignedMentorId: mentorId,
      });

      await expect(service.unclaimSnippet(mentorId, snippetId)).rejects.toThrow(
        new ConflictException('Cannot unclaim a completed code snippet'),
      );
    });

    it.each([
      SnippetStatus.DRAFT,
      SnippetStatus.PENDING_AI,
      SnippetStatus.AWAITING_MENTOR,
      SnippetStatus.REJECTED,
    ])(
      'throws ConflictException when snippet is in %s status',
      async (status) => {
        prisma.codeSnippet.updateMany.mockResolvedValue({ count: 0 });
        prisma.codeSnippet.findUnique.mockResolvedValue({
          status,
          assignedMentorId: null,
        });

        await expect(
          service.unclaimSnippet(mentorId, snippetId),
        ).rejects.toThrow(
          new ConflictException('Code snippet is not currently under review'),
        );
      },
    );
  });
});
