import { Provider } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { aiConfig, AiProviderName } from './ai.config';
import { AI_PROVIDER } from './ai.constants';
import type { AiProvider } from './ai.types';
import { GeminiProvider } from './providers/gemini.provider';

export const AiProviderFactory: Provider<AiProvider> = {
  provide: AI_PROVIDER,
  inject: [aiConfig.KEY],
  useFactory: (config: ConfigType<typeof aiConfig>): AiProvider => {
    switch (config.provider) {
      case AiProviderName.Gemini:
        return new GeminiProvider({
          apiKey: config.geminiApiKey,
          model: config.model,
          timeoutMs: config.timeoutMs,
        });
    }
  },
};
