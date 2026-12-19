import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { aiConfig } from './ai.config';
import { AiProviderFactory } from './ai.provider';

@Module({
  imports: [ConfigModule.forFeature(aiConfig)],
  providers: [AiProviderFactory],
  exports: [AiProviderFactory],
})
export class AiModule {}
