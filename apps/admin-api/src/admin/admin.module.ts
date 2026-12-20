import { CloudinaryModule } from '@app/cloudinary';
import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { adminAuthConfig } from './configs/admin-auth.config';
import { AdminCookieService } from './admin-cookie.service';
import { adminSeedConfig } from './configs/admin-seed.config';
import { ADMIN_JWT_AUDIENCE, ADMIN_JWT_ISSUER } from './admin.constants';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminJwtAuthGuard } from './guards/admin-jwt-auth.guard';
import { AdminSeedGuard } from './guards/admin-seed.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule.forFeature(adminAuthConfig)],
      inject: [adminAuthConfig.KEY],
      useFactory: (config: ConfigType<typeof adminAuthConfig>) => ({
        secret: config.jwtSecret,
        signOptions: {
          algorithm: 'HS256',
          expiresIn: config.jwtExpiresInSeconds,
          issuer: ADMIN_JWT_ISSUER,
          audience: ADMIN_JWT_AUDIENCE,
        },
        verifyOptions: {
          algorithms: ['HS256'],
          issuer: ADMIN_JWT_ISSUER,
          audience: ADMIN_JWT_AUDIENCE,
        },
      }),
    }),
    ConfigModule.forFeature(adminAuthConfig),
    ConfigModule.forFeature(adminSeedConfig),
    CloudinaryModule,
  ],
  controllers: [AdminController],
  providers: [
    AdminService,
    AdminCookieService,
    AdminSeedGuard,
    { provide: APP_GUARD, useClass: AdminJwtAuthGuard },
  ],
})
export class AdminModule {}
