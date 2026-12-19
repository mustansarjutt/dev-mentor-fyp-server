import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  type GenerateContentResponse,
} from '@google/genai';
import { z } from 'zod';
import { AiProviderError } from '../ai-provider.error';
import type {
  AiProvider,
  StructuredGenerationRequest,
  StructuredGenerationResult,
} from '../ai.types';

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

const BLOCKED_FINISH_REASONS = new Set<FinishReason>([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

const RETRY_DELAY_PATTERN = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/;

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    private readonly options: GeminiProviderOptions,
    client?: GoogleGenAI,
  ) {
    this.client =
      client ??
      new GoogleGenAI({
        apiKey: options.apiKey,
        httpOptions: {
          timeout: options.timeoutMs,
          retryOptions: { attempts: 1 },
        },
      });
  }

  async generateStructured<T>({
    system,
    prompt,
    schema,
    maxOutputTokens,
  }: StructuredGenerationRequest<T>): Promise<StructuredGenerationResult<T>> {
    const startedAt = Date.now();

    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent({
        model: this.options.model,
        contents: prompt,
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          responseJsonSchema: toResponseJsonSchema(schema),
          maxOutputTokens,
        },
      });
    } catch (error) {
      throw toAiProviderError(error);
    }

    const latencyMs = Date.now() - startedAt;
    const data = this.parseResponse(response, schema);
    const usage = response.usageMetadata;

    return {
      data,
      provider: this.name,
      model: response.modelVersion ?? this.options.model,
      usage: {
        inputTokens: usage?.promptTokenCount ?? null,
        outputTokens:
          usage?.candidatesTokenCount === undefined &&
          usage?.thoughtsTokenCount === undefined
            ? null
            : (usage.candidatesTokenCount ?? 0) +
              (usage.thoughtsTokenCount ?? 0),
      },
      latencyMs,
    };
  }

  private parseResponse<T>(
    response: GenerateContentResponse,
    schema: StructuredGenerationRequest<T>['schema'],
  ): T {
    const blockReason = response.promptFeedback?.blockReason;
    if (blockReason) {
      throw new AiProviderError('refusal', `Prompt blocked: ${blockReason}`);
    }

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
      throw new AiProviderError('refusal', `Response blocked: ${finishReason}`);
    }

    if (finishReason === FinishReason.MAX_TOKENS) {
      throw new AiProviderError(
        'invalid_output',
        'Response was truncated at the output token limit',
      );
    }

    const text = response.text;
    if (!text) {
      throw new AiProviderError('invalid_output', 'Response was empty');
    }

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new AiProviderError('invalid_output', 'Response was not JSON', {
        cause: error,
      });
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new AiProviderError(
        'invalid_output',
        `Response did not match the schema: ${z.prettifyError(parsed.error)}`,
        { cause: parsed.error },
      );
    }

    return parsed.data;
  }
}

export function toAiProviderError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) {
    return error;
  }

  if (error instanceof ApiError) {
    const message = `Gemini API error ${error.status}: ${error.message}`;
    const options = { cause: error };

    if (error.status === 429) {
      return new AiProviderError('rate_limit', message, {
        ...options,
        retryAfterMs: parseRetryAfterMs(error.message),
      });
    }
    if (error.status === 401 || error.status === 403) {
      return new AiProviderError('auth', message, options);
    }
    if (error.status === 408) {
      return new AiProviderError('timeout', message, options);
    }
    if (error.status >= 500) {
      return new AiProviderError('server', message, options);
    }
    return new AiProviderError('bad_request', message, options);
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return new AiProviderError('timeout', 'Gemini request timed out', {
      cause: error,
    });
  }

  const message = error instanceof Error ? error.message : String(error);
  return new AiProviderError('server', `Gemini request failed: ${message}`, {
    cause: error,
  });
}

function toResponseJsonSchema(
  schema: StructuredGenerationRequest<unknown>['schema'],
) {
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;
  return jsonSchema;
}

function parseRetryAfterMs(message: string): number | undefined {
  const match = RETRY_DELAY_PATTERN.exec(message);
  return match ? Math.ceil(Number(match[1]) * 1000) : undefined;
}
