import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import { appConfig } from '../config';
import { authConfig } from './auth.config';
import { ACCESS_TOKEN_COOKIE } from './auth.constants';

@Injectable()
export class AuthCookieService {
  constructor(
    @Inject(authConfig.KEY)
    private readonly auth: ConfigType<typeof authConfig>,
    @Inject(appConfig.KEY)
    private readonly app: ConfigType<typeof appConfig>,
  ) {}

  setAccessToken(res: Response, token: string) {
    res.cookie(ACCESS_TOKEN_COOKIE, token, {
      ...this.options(),
      maxAge: this.auth.jwtExpiresInSeconds * 1000,
    });
  }

  clearAccessToken(res: Response) {
    res.clearCookie(ACCESS_TOKEN_COOKIE, this.options());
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
