import { UserRole } from '@app/prisma';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IS_PUBLIC_KEY, Public, Roles, ROLES_KEY } from '../decorators';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  let guard: RolesGuard;

  beforeEach(async () => {
    jest.clearAllMocks();
    reflector.getAllAndOverride.mockReturnValue(undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [RolesGuard, { provide: Reflector, useValue: reflector }],
    }).compile();

    guard = moduleRef.get(RolesGuard);
  });

  function contextWith(
    role?: UserRole,
    handler: () => void = () => undefined,
    targetClass: new () => unknown = class {},
  ) {
    const request = role === undefined ? {} : { user: { id: 'u1', role } };
    return {
      getHandler: () => handler,
      getClass: () => targetClass,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  it('allows public routes without checking roles or user', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === IS_PUBLIC_KEY) return true;
      if (key === ROLES_KEY) return [UserRole.SENIOR_MENTOR];
      return undefined;
    });

    expect(guard.canActivate(contextWith())).toBe(true);
  });

  it.each([
    ['no roles metadata', undefined],
    ['empty roles metadata', []],
  ])('allows routes with %s', (_case, roles) => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === ROLES_KEY) return roles;
      return undefined;
    });

    expect(guard.canActivate(contextWith(UserRole.JUNIOR_DEVELOPER))).toBe(
      true,
    );
  });

  it('allows a user whose role matches the required role', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === ROLES_KEY) return [UserRole.JUNIOR_DEVELOPER];
      return undefined;
    });

    expect(guard.canActivate(contextWith(UserRole.JUNIOR_DEVELOPER))).toBe(
      true,
    );
  });

  it('allows a user whose role matches any of multiple required roles', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === ROLES_KEY) {
        return [UserRole.JUNIOR_DEVELOPER, UserRole.SENIOR_MENTOR];
      }
      return undefined;
    });

    expect(guard.canActivate(contextWith(UserRole.SENIOR_MENTOR))).toBe(true);
  });

  it('rejects a user whose role does not match', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === ROLES_KEY) return [UserRole.JUNIOR_DEVELOPER];
      return undefined;
    });

    expect(() =>
      guard.canActivate(contextWith(UserRole.SENIOR_MENTOR)),
    ).toThrow(
      new ForbiddenException(
        'You do not have permission to access this resource',
      ),
    );
  });

  it('rejects a role-protected route when request.user is missing', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === ROLES_KEY) return [UserRole.JUNIOR_DEVELOPER];
      return undefined;
    });

    expect(() => guard.canActivate(contextWith())).toThrow(ForbiddenException);
  });

  it('resolves @Roles and @Public metadata with handler overriding class', () => {
    @Roles(UserRole.JUNIOR_DEVELOPER)
    class SampleController {
      @Roles(UserRole.SENIOR_MENTOR)
      mentorOnly(this: void) {}

      @Public()
      openRoute(this: void) {}

      inheritedRoute(this: void) {}
    }

    const realGuard = new RolesGuard(new Reflector());
    const proto = SampleController.prototype;

    expect(
      realGuard.canActivate(
        contextWith(UserRole.SENIOR_MENTOR, proto.mentorOnly, SampleController),
      ),
    ).toBe(true);
    expect(() =>
      realGuard.canActivate(
        contextWith(
          UserRole.JUNIOR_DEVELOPER,
          proto.mentorOnly,
          SampleController,
        ),
      ),
    ).toThrow(ForbiddenException);

    expect(
      realGuard.canActivate(
        contextWith(undefined, proto.openRoute, SampleController),
      ),
    ).toBe(true);

    expect(
      realGuard.canActivate(
        contextWith(
          UserRole.JUNIOR_DEVELOPER,
          proto.inheritedRoute,
          SampleController,
        ),
      ),
    ).toBe(true);
  });
});
