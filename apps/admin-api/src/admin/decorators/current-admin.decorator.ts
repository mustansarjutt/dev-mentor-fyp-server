import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthAdmin, AuthenticatedAdminRequest } from '../admin.types';

export const CurrentAdmin = createParamDecorator(
  (field: keyof AuthAdmin | undefined, context: ExecutionContext) => {
    const { admin } = context
      .switchToHttp()
      .getRequest<AuthenticatedAdminRequest>();
    return field ? admin[field] : admin;
  },
);
