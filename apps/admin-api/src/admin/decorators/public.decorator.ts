import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'admin:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
