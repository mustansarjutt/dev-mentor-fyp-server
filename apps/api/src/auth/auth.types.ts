import type { User, UserRole } from '@app/prisma';
import type { Request } from 'express';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export type AuthUser = Omit<User, 'password'>;

export type AuthenticatedRequest = Request & { user: AuthUser };
