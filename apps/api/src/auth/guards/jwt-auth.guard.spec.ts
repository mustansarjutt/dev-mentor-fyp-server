import { PrismaService, UserRole, UserStatus } from '@app/prisma';
import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const secret = 'x'.repeat(32);
  const jwt = new JwtService({ secret });
  const reflector = { getAllAndOverride: jest.fn() };
  const prisma = { user: { findUnique: jest.fn() } };
  let guard: JwtAuthGuard;

  const user = {
    id: 'u1',
    email: 'ali@test.com',
    role: UserRole.JUNIOR_DEVELOPER,
    status: UserStatus.ACTIVE,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    reflector.getAllAndOverride.mockReturnValue(undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        { provide: Reflector, useValue: reflector },
        { provide: JwtService, useValue: jwt },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    guard = moduleRef.get(JwtAuthGuard);
  });

  function contextWith(authorization?: string) {
    const request: { headers: object; user?: unknown } = {
      headers: authorization ? { authorization } : {},
    };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  }

  const signFor = (sub: string, options = {}) =>
    jwt.sign({ sub, email: 'ali@test.com', role: user.role }, options);

  it('allows public routes without a token', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(contextWith().context)).resolves.toBe(true);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('attaches the user for a valid bearer token', async () => {
    prisma.user.findUnique.mockResolvedValue(user);
    const { context, request } = contextWith(`Bearer ${signFor('u1')}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      omit: { password: true },
    });
    expect(request.user).toBe(user);
  });

  it.each([
    ['no header', undefined],
    ['a non-bearer scheme', `Basic ${signFor('u1')}`],
    ['an empty bearer token', 'Bearer '],
  ])('rejects a request with %s', async (_case, header) => {
    await expect(
      guard.canActivate(contextWith(header).context),
    ).rejects.toThrow('Missing access token');
  });

  it.each([
    ['a tampered token', () => `${signFor('u1')}x`],
    [
      'a token signed with another secret',
      () => new JwtService({ secret: 'y'.repeat(32) }).sign({ sub: 'u1' }),
    ],
    ['an expired token', () => signFor('u1', { expiresIn: -10 })],
  ])('rejects %s', async (_case, token) => {
    await expect(
      guard.canActivate(contextWith(`Bearer ${token()}`).context),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a token for a user that no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      guard.canActivate(contextWith(`Bearer ${signFor('gone')}`).context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a suspended user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...user,
      status: UserStatus.SUSPENDED,
    });

    await expect(
      guard.canActivate(contextWith(`Bearer ${signFor('u1')}`).context),
    ).rejects.toThrow(ForbiddenException);
  });
});
