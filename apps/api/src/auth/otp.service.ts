import { RedisService } from '@app/redis';
import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  OtpPurpose,
} from './auth.constants';

interface OtpRecord<T> {
  otpHash: string;
  payload: T;
}

@Injectable()
export class OtpService {
  constructor(private readonly redis: RedisService) {}

  async issue<T>(
    purpose: OtpPurpose,
    email: string,
    payload: T,
  ): Promise<string | null> {
    const keys = this.keys(purpose, email);

    const acquired = await this.redis.setIfNotExists(
      keys.cooldown,
      '1',
      OTP_RESEND_COOLDOWN_SECONDS,
    );
    if (!acquired) return null;

    const otp = randomInt(0, 10 ** OTP_LENGTH)
      .toString()
      .padStart(OTP_LENGTH, '0');
    const record: OtpRecord<T> = { otpHash: this.hash(otp), payload };

    await this.redis.del(keys.attempts);
    await this.redis.set(keys.record, JSON.stringify(record), OTP_TTL_SECONDS);

    return otp;
  }

  async verify<T>(purpose: OtpPurpose, email: string, otp: string): Promise<T> {
    const keys = this.keys(purpose, email);
    const raw = await this.redis.get(keys.record);

    if (!raw) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    const record = JSON.parse(raw) as OtpRecord<T>;

    if (!this.matches(otp, record.otpHash)) {
      const attempts = await this.redis.incr(keys.attempts);
      if (attempts === 1) {
        await this.redis.expire(keys.attempts, OTP_TTL_SECONDS);
      }

      if (attempts >= OTP_MAX_ATTEMPTS) {
        await this.revoke(purpose, email);
        throw new BadRequestException(
          'Too many incorrect attempts. Please request a new OTP',
        );
      }

      throw new BadRequestException('Invalid or expired OTP');
    }

    const consumed = await this.redis.getdel(keys.record);
    if (!consumed) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    await this.redis.del(keys.attempts);
    return record.payload;
  }

  async revoke(purpose: OtpPurpose, email: string): Promise<void> {
    const keys = this.keys(purpose, email);
    await this.redis.del(keys.record, keys.attempts, keys.cooldown);
  }

  private keys(purpose: OtpPurpose, email: string) {
    const base = `otp:${purpose}:${email}`;
    return {
      record: base,
      attempts: `${base}:attempts`,
      cooldown: `${base}:cooldown`,
    };
  }

  private hash(otp: string): string {
    return createHash('sha256').update(otp).digest('hex');
  }

  private matches(otp: string, expectedHash: string): boolean {
    return timingSafeEqual(
      Buffer.from(this.hash(otp), 'hex'),
      Buffer.from(expectedHash, 'hex'),
    );
  }
}
