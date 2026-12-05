import { PrismaModule } from '@app/prisma';
import { RedisModule } from '@app/redis';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { appConfig } from './config';
import { UserModule } from './user/user.module';
import { CodeSnippetModule } from './code-snippet/code-snippet.module';
import { ReadonlyModules } from './readonly-modules/readonly.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [appConfig],
    }),
    PrismaModule,
    RedisModule,
    AuthModule,
    UserModule,
    CodeSnippetModule,
    ReadonlyModules,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
