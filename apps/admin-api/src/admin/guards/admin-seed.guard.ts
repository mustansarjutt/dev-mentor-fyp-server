import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { adminSeedConfig } from '../configs/admin-seed.config';
import { ADMIN_SEED_HEADER } from '../admin.constants';

@Injectable()
export class AdminSeedGuard implements CanActivate {
  constructor(
    @Inject(adminSeedConfig.KEY)
    private readonly seed: ConfigType<typeof adminSeedConfig>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const { credentials: seed } = this.seed;
    if (!seed) throw new ForbiddenException('Admin seeding is disabled');

    const request = context.switchToHttp().getRequest<Request>();
    const key = request.headers[ADMIN_SEED_HEADER];
    if (typeof key !== 'string') {
      throw new UnauthorizedException('Invalid seed key');
    }

    const supplied = Buffer.from(key);
    const expected = Buffer.from(seed.key);
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      throw new UnauthorizedException('Invalid seed key');
    }
    return true;
  }
}
