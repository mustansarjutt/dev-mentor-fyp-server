import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { appConfig } from '../config';
import { AuthCookieService } from './auth-cookie.service';
import { authConfig } from './auth.config';
import { ACCESS_TOKEN_COOKIE } from './auth.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;

  const authService = { loginUser: jest.fn(), verifyOtp: jest.fn() };
  const res = { cookie: jest.fn(), clearCookie: jest.fn() };
  const response = res as unknown as Response;

  async function createController(isProduction: boolean) {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthCookieService,
        { provide: AuthService, useValue: authService },
        { provide: authConfig.KEY, useValue: { jwtExpiresInSeconds: 3600 } },
        { provide: appConfig.KEY, useValue: { isProduction } },
      ],
    }).compile();

    return moduleRef.get(AuthController);
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    controller = await createController(false);
  });

  it('sets the token as an HttpOnly cookie on login and keeps it out of the body', async () => {
    authService.loginUser.mockResolvedValue({
      message: 'Logged in successfully',
      accessToken: 'token',
      user: { id: 'u1' },
    });

    const body = await controller.loginUser(
      { email: 'ali@test.com', password: 'Secret#123' },
      response,
    );

    expect(body).toEqual({
      message: 'Logged in successfully',
      user: { id: 'u1' },
    });
    expect(res.cookie).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE, 'token', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 3_600_000,
    });
  });

  it('sets the token cookie after verifying the OTP', async () => {
    authService.verifyOtp.mockResolvedValue({
      message: 'Email verified',
      accessToken: 'token',
      user: { id: 'u1' },
    });

    const body = await controller.verifyOtp(
      { email: 'ali@test.com', otp: '123456' },
      response,
    );

    expect(body).not.toHaveProperty('accessToken');
    expect(res.cookie).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      'token',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('only sends the cookie over HTTPS in production', async () => {
    controller = await createController(true);
    authService.loginUser.mockResolvedValue({ accessToken: 'token' });

    await controller.loginUser(
      { email: 'ali@test.com', password: 'Secret#123' },
      response,
    );

    expect(res.cookie).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      'token',
      expect.objectContaining({ secure: true }),
    );
  });

  it('clears the cookie with matching options on logout', () => {
    expect(controller.logout(response)).toEqual({
      message: 'Logged out successfully',
    });
    expect(res.clearCookie).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });
  });
});
