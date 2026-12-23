import { PrismaModule } from '@app/prisma';
import { RedisModule, redisConfig } from '@app/redis';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { appConfig } from './config';
import { UserModule } from './user/user.module';
import { CodeSnippetModule } from './code-snippet/code-snippet.module';
import { ReadonlyModules } from './readonly-modules/readonly.module';
import { ArticleFeedbackModule } from './article-feedback/article-feedback.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [appConfig],
    }),
    PrismaModule,
    RedisModule,
    BullModule.forRootAsync({
      imports: [ConfigModule.forFeature(redisConfig)],
      inject: [redisConfig.KEY],
      useFactory: (config: ConfigType<typeof redisConfig>) => ({
        connection: {
          host: config.host,
          port: config.port,
          password: config.password,
          maxRetriesPerRequest: null,
        },
        prefix: 'dev-mentor',
      }),
    }),
    AuthModule,
    UserModule,
    CodeSnippetModule,
    ReadonlyModules,
    ArticleFeedbackModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
