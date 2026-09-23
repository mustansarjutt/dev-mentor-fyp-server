import { Test } from '@nestjs/testing';
import { redisConfig } from './redis.config';
import { RedisService } from './redis.service';

const mockClient = {
  on: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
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

  it('sets a key only if it does not exist', async () => {
    mockClient.set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);

    await expect(service.setIfNotExists('lock', '1', 60)).resolves.toBe(true);
    await expect(service.setIfNotExists('lock', '1', 60)).resolves.toBe(false);
    expect(mockClient.set).toHaveBeenCalledWith('lock', '1', 'EX', 60, 'NX');
  });

  it('deletes several keys in one command', async () => {
    await service.del('a', 'b', 'c');

    expect(mockClient.del).toHaveBeenCalledTimes(1);
    expect(mockClient.del).toHaveBeenCalledWith('a', 'b', 'c');
  });
});
