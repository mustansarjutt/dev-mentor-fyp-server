import { ApiError, FinishReason, type GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AiProviderError } from '../ai-provider.error';
import { GeminiProvider } from './gemini.provider';

const schema = z.object({ verdict: z.string(), score: z.number() });

describe('GeminiProvider', () => {
  const generateContent = jest.fn();
  const client = { models: { generateContent } } as unknown as GoogleGenAI;
  const provider = new GeminiProvider(
    { apiKey: 'test-key', model: 'gemini-test', timeoutMs: 1000 },
    client,
  );

  const request = { system: 'system', prompt: 'prompt', schema };

  const respond = (text: string | undefined, extra: object = {}) =>
    generateContent.mockResolvedValueOnce({
      text,
      candidates: [{ finishReason: FinishReason.STOP }],
      ...extra,
    });

  const providerError = async () => {
    try {
      await provider.generateStructured(request);
    } catch (error) {
      return error as AiProviderError;
    }
    throw new Error('Expected generateStructured to throw');
  };

  beforeEach(() => jest.clearAllMocks());

  it('returns parsed data, usage and the model version', async () => {
    respond('{"verdict":"GOOD","score":90}', {
      modelVersion: 'gemini-test-001',
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 50,
        thoughtsTokenCount: 20,
      },
    });

    const result = await provider.generateStructured(request);

    expect(result).toMatchObject({
      data: { verdict: 'GOOD', score: 90 },
      provider: 'gemini',
      model: 'gemini-test-001',
      usage: { inputTokens: 100, outputTokens: 70 },
    });

    const [{ model, config }] = generateContent.mock.calls[0] as [
      { model: string; config: Record<string, unknown> },
    ];
    expect(model).toBe('gemini-test');
    expect(config).toMatchObject({
      systemInstruction: 'system',
      responseMimeType: 'application/json',
    });
    expect(config.responseJsonSchema).toMatchObject({ type: 'object' });
    expect(config.responseJsonSchema).not.toHaveProperty('$schema');
  });

  it('reports output that does not match the schema as invalid_output', async () => {
    respond('{"verdict":"GOOD"}');

    const error = await providerError();

    expect(error).toBeInstanceOf(AiProviderError);
    expect(error.kind).toBe('invalid_output');
    expect(error.retryable).toBe(true);
  });

  it('reports a non-JSON reply as invalid_output', async () => {
    respond('not json');

    expect((await providerError()).kind).toBe('invalid_output');
  });

  it('reports a truncated reply as invalid_output', async () => {
    respond('{"verdict":', {
      candidates: [{ finishReason: FinishReason.MAX_TOKENS }],
    });

    expect((await providerError()).kind).toBe('invalid_output');
  });

  it('reports a safety block as a non-retryable refusal', async () => {
    respond(undefined, { candidates: [{ finishReason: FinishReason.SAFETY }] });

    const error = await providerError();

    expect(error.kind).toBe('refusal');
    expect(error.retryable).toBe(false);
  });

  it('maps a 429 to rate_limit with the retry delay', async () => {
    generateContent.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message:
          '{"error":{"code":429,"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"33s"}]}}',
      }),
    );

    const error = await providerError();

    expect(error.kind).toBe('rate_limit');
    expect(error.retryAfterMs).toBe(33000);
    expect(error.retryable).toBe(true);
  });

  it.each([
    [503, 'server', true],
    [403, 'auth', false],
    [400, 'bad_request', false],
  ])('maps status %d to %s', async (status, kind, retryable) => {
    generateContent.mockRejectedValueOnce(
      new ApiError({ status, message: 'error' }),
    );

    const error = await providerError();

    expect(error.kind).toBe(kind);
    expect(error.retryable).toBe(retryable);
  });

  it('maps an aborted request to timeout', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    generateContent.mockRejectedValueOnce(abort);

    expect((await providerError()).kind).toBe('timeout');
  });
});
