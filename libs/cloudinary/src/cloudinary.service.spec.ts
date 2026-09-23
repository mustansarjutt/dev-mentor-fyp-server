import { Test } from '@nestjs/testing';
import type { UploadApiOptions } from 'cloudinary';
import { cloudinaryConfig } from './cloudinary.config';
import { CLOUDINARY, CloudinaryFolder } from './cloudinary.constants';
import { CloudinaryService } from './cloudinary.service';

type UploadCallback = (error?: { message: string }, result?: unknown) => void;

describe('CloudinaryService', () => {
  let service: CloudinaryService;
  let uploadCallback: UploadCallback;
  const stream = { end: jest.fn() };
  const client = {
    uploader: {
      upload_stream: jest.fn(
        (_options: UploadApiOptions, callback: UploadCallback) => {
          uploadCallback = callback;
          return stream;
        },
      ),
      destroy: jest.fn(),
    },
    url: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        CloudinaryService,
        { provide: CLOUDINARY, useValue: client },
        {
          provide: cloudinaryConfig.KEY,
          useValue: {
            cloudName: 'demo',
            apiKey: 'key',
            apiSecret: 'secret',
            folder: 'dev-mentor',
          },
        },
      ],
    }).compile();

    service = moduleRef.get(CloudinaryService);
  });

  it('uploads a buffer to the given folder under the root folder', async () => {
    const buffer = Buffer.from('file');
    const promise = service.upload(buffer, CloudinaryFolder.USERS, {
      public_id: 'avatar',
    });
    uploadCallback(undefined, { public_id: 'dev-mentor/users/avatar' });

    await expect(promise).resolves.toEqual({
      public_id: 'dev-mentor/users/avatar',
    });
    expect(client.uploader.upload_stream).toHaveBeenCalledWith(
      {
        folder: 'dev-mentor/users',
        resource_type: 'auto',
        public_id: 'avatar',
      },
      expect.any(Function),
    );
    expect(stream.end).toHaveBeenCalledWith(buffer);
  });

  it('rejects with an Error when the upload fails', async () => {
    const promise = service.upload(Buffer.from('file'), CloudinaryFolder.POSTS);
    uploadCallback({ message: 'Invalid image file' });

    await expect(promise).rejects.toThrow(
      'Cloudinary upload failed: Invalid image file',
    );
  });

  it('deletes an asset and reports whether it existed', async () => {
    client.uploader.destroy.mockResolvedValueOnce({ result: 'ok' });
    await expect(service.delete('dev-mentor/avatar')).resolves.toBe(true);
    expect(client.uploader.destroy).toHaveBeenCalledWith('dev-mentor/avatar', {
      resource_type: 'image',
      invalidate: true,
    });

    client.uploader.destroy.mockResolvedValueOnce({ result: 'not found' });
    await expect(service.delete('missing', 'video')).resolves.toBe(false);
  });

  it('builds secure URLs', () => {
    client.url.mockReturnValue('https://res.cloudinary.com/demo/x.png');

    expect(service.getUrl('x', { width: 100 })).toBe(
      'https://res.cloudinary.com/demo/x.png',
    );
    expect(client.url).toHaveBeenCalledWith('x', { secure: true, width: 100 });
  });
});
