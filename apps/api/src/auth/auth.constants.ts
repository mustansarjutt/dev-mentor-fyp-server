export const BCRYPT_SALT_ROUNDS = 12;

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export enum OtpPurpose {
  Register = 'register',
  ResetPassword = 'reset-password',
}

export const ACCESS_TOKEN_COOKIE = 'access_token';
