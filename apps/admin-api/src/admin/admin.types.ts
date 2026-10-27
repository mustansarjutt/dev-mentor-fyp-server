import type { Admin } from '@app/prisma';
import type { Request } from 'express';

export interface AdminJwtPayload {
  sub: string;
  email: string;
  jti: string;
  exp: number;
}

export type AuthAdmin = Omit<Admin, 'password'>;

export type AuthenticatedAdminRequest = Request & {
  admin: AuthAdmin;
  adminToken: AdminJwtPayload;
};
