import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type {
  ImageTransformationOptions,
  UploadApiOptions,
  UploadApiResponse,
  UrlOptions,
} from 'cloudinary';
import { cloudinaryConfig } from './cloudinary.config';
import { CLOUDINARY, CloudinaryFolder } from './cloudinary.constants';
import type { CloudinaryClient } from './cloudinary.provider';

export type CloudinaryResourceType = 'image' | 'video' | 'raw';

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  constructor(
    @Inject(CLOUDINARY) private readonly cloudinary: CloudinaryClient,
    @Inject(cloudinaryConfig.KEY)
    private readonly config: ConfigType<typeof cloudinaryConfig>,
  ) {}

  upload(
    file: Buffer,
    folder: CloudinaryFolder,
    options: Omit<UploadApiOptions, 'folder'> = {},
  ): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const stream = this.cloudinary.uploader.upload_stream(
        {
          resource_type: 'auto',
          ...options,
          folder: `${this.config.folder}/${folder}`,
        },
        (error, result) => {
          if (error || !result) {
            this.logger.error(`Upload failed: ${error?.message}`);
            return reject(
              new Error(
                `Cloudinary upload failed: ${error?.message ?? 'empty response'}`,
                { cause: error },
              ),
            );
          }

          resolve(result);
        },
      );

      stream.end(file);
    });
  }

  async delete(
    publicId: string,
    resourceType: CloudinaryResourceType = 'image',
  ): Promise<boolean> {
    const response = (await this.cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      invalidate: true,
    })) as { result: string };

    return response.result === 'ok';
  }

  getUrl(
    publicId: string,
    options: UrlOptions & ImageTransformationOptions = {},
  ): string {
    return this.cloudinary.url(publicId, { secure: true, ...options });
  }
}
