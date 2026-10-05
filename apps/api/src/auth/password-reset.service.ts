import { RedisService } from '@app/redis';
import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  PASSWORD_RESET_COOLDOWN_SECONDS,
  PASSWORD_RESET_TOKEN_BYTES,
  PASSWORD_RESET_TTL_SECONDS,
} from './auth.constants';

@Injectable()
export class PasswordResetService {
  constructor(private readonly redis: RedisService) {}

  async issue(userId: string): Promise<string | null> {
    const keys = this.userKeys(userId);

    const acquired = await this.redis.setIfNotExists(
      keys.cooldown,
      '1',
      PASSWORD_RESET_COOLDOWN_SECONDS,
    );
    if (!acquired) return null;

    await this.discardActiveToken(userId);

    const token = randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString('base64url');
    const tokenHash = this.hash(token);

    await this.redis.set(
      this.tokenKey(tokenHash),
      userId,
      PASSWORD_RESET_TTL_SECONDS,
    );
    await this.redis.set(keys.active, tokenHash, PASSWORD_RESET_TTL_SECONDS);

    return token;
  }

  async consume(token: string): Promise<string> {
    const userId = await this.redis.getdel(this.tokenKey(this.hash(token)));
    if (!userId) {
      throw new BadRequestException('Invalid or expired password reset link');
    }

    return userId;
  }

  async revoke(userId: string): Promise<void> {
    const keys = this.userKeys(userId);
    await this.discardActiveToken(userId);
    await this.redis.del(keys.active, keys.cooldown);
  }

  private async discardActiveToken(userId: string) {
    const activeHash = await this.redis.get(this.userKeys(userId).active);
    if (activeHash) await this.redis.del(this.tokenKey(activeHash));
  }

  private tokenKey(tokenHash: string) {
    return `password-reset:token:${tokenHash}`;
  }

  private userKeys(userId: string) {
    const base = `password-reset:user:${userId}`;
    return { active: base, cooldown: `${base}:cooldown` };
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
