import { Test } from '@nestjs/testing';
import { redisConfig } from './redis.config';
import { RedisService } from './redis.service';

const mockClient = {
  on: jest.fn(),
  set: jest.fn(),
};

jest.mock('ioredis', () => ({
  Redis: jest.fn(() => mockClient),
}));

describe('RedisService', () => {
  let service: RedisService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        RedisService,
        {
          provide: redisConfig.KEY,
          useValue: { host: 'localhost', port: 6379, password: undefined },
        },
      ],
    }).compile();

    service = moduleRef.get(RedisService);
  });

  it('sets a key with a TTL exactly once', async () => {
    await service.set('otp:user', '1234', 60);

    expect(mockClient.set).toHaveBeenCalledTimes(1);
    expect(mockClient.set).toHaveBeenCalledWith('otp:user', '1234', 'EX', 60);
  });

  it('sets a key without a TTL', async () => {
    await service.set('key', 'value');

    expect(mockClient.set).toHaveBeenCalledTimes(1);
    expect(mockClient.set).toHaveBeenCalledWith('key', 'value');
  });
});
