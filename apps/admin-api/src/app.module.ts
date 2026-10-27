import { PrismaModule } from '@app/prisma';
import { RedisModule } from '@app/redis';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './admin/admin.module';
import { adminConfig } from './config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [adminConfig],
    }),
    PrismaModule,
    RedisModule,
    AdminModule,
  ],
})
export class AppModule {}
