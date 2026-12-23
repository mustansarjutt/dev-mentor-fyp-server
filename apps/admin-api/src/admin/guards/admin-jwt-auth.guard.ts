import { PrismaService } from '@app/prisma';
import { RedisService } from '@app/redis';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  ADMIN_ACCESS_TOKEN_COOKIE,
  ADMIN_TOKEN_BLACKLIST_PREFIX,
} from '../admin.constants';
import type {
  AdminJwtPayload,
  AuthenticatedAdminRequest,
} from '../admin.types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

const INVALID_TOKEN_MESSAGE = 'Invalid or expired access token';

@Injectable()
export class AdminJwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedAdminRequest>();
    const token: unknown = request.cookies?.[ADMIN_ACCESS_TOKEN_COOKIE];
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedException('Missing access token');
    }

    let payload: AdminJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<AdminJwtPayload>(token);
      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        typeof payload.email !== 'string' ||
        !payload.email ||
        typeof payload.jti !== 'string' ||
        !payload.jti ||
        !Number.isSafeInteger(payload.exp) ||
        payload.exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new Error('Invalid token claims');
      }
    } catch {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    if (
      await this.redis.exists(`${ADMIN_TOKEN_BLACKLIST_PREFIX}${payload.jti}`)
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    const admin = await this.prisma.admin.findUnique({
      where: { id: payload.sub },
      omit: { password: true },
    });
    if (!admin) throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);

    request.admin = admin;
    request.adminToken = payload;
    return true;
  }
}
