import { Provider } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryConfig } from './cloudinary.config';
import { CLOUDINARY } from './cloudinary.constants';

export type CloudinaryClient = typeof cloudinary;

export const CloudinaryProvider: Provider<CloudinaryClient> = {
  provide: CLOUDINARY,
  inject: [cloudinaryConfig.KEY],
  useFactory: (config: ConfigType<typeof cloudinaryConfig>) => {
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      secure: true,
    });

    return cloudinary;
  },
};
