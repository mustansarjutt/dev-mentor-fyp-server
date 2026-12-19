import { aiConfig } from './ai.config';

const AI_ENV_KEYS = [
  'AI_PROVIDER',
  'AI_MODEL',
  'AI_REQUEST_TIMEOUT_MS',
  'GEMINI_API_KEY',
];

describe('aiConfig', () => {
  const originalEnv = process.env;

  const useEnv = (values: Record<string, string>) => {
    const env = { ...originalEnv };
    for (const key of AI_ENV_KEYS) {
      delete env[key];
    }
    process.env = { ...env, ...values };
  };

  afterEach(() => {
    process.env = originalEnv;
  });

  it('defaults to Gemini and reads the model and key', () => {
    useEnv({ AI_MODEL: 'gemini-test', GEMINI_API_KEY: 'test-key' });

    expect(aiConfig()).toEqual({
      provider: 'gemini',
      model: 'gemini-test',
      timeoutMs: 60000,
      geminiApiKey: 'test-key',
    });
  });

  it('fails when the Gemini key is missing', () => {
    useEnv({ AI_PROVIDER: 'gemini', AI_MODEL: 'gemini-test' });

    expect(() => aiConfig()).toThrow(/GEMINI_API_KEY/);
  });

  it('fails when the model is missing', () => {
    useEnv({ GEMINI_API_KEY: 'test-key' });

    expect(() => aiConfig()).toThrow(/AI_MODEL/);
  });

  it('rejects an unknown provider', () => {
    useEnv({
      AI_PROVIDER: 'unknown',
      AI_MODEL: 'gemini-test',
      GEMINI_API_KEY: 'test-key',
    });

    expect(() => aiConfig()).toThrow(/AI_PROVIDER/);
  });
});
