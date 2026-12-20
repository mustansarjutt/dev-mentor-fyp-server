import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import { adminConfig } from '../config/admin.config';
import { adminAuthConfig } from './configs/admin-auth.config';
import { ADMIN_ACCESS_TOKEN_COOKIE } from './admin.constants';

@Injectable()
export class AdminCookieService {
  constructor(
    @Inject(adminAuthConfig.KEY)
    private readonly auth: ConfigType<typeof adminAuthConfig>,
    @Inject(adminConfig.KEY)
    private readonly app: ConfigType<typeof adminConfig>,
  ) {}

  setAccessToken(res: Response, token: string) {
    res.cookie(ADMIN_ACCESS_TOKEN_COOKIE, token, {
      ...this.options(),
      maxAge: this.auth.jwtExpiresInSeconds * 1000,
    });
  }

  clearAccessToken(res: Response) {
    res.clearCookie(ADMIN_ACCESS_TOKEN_COOKIE, this.options());
  }

  private options(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.app.isProduction,
      sameSite: 'lax',
      path: '/',
    };
  }
}
