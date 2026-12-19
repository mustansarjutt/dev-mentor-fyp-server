import type { ZodType } from 'zod';

export interface StructuredGenerationRequest<T> {
  system: string;
  prompt: string;
  schema: ZodType<T>;
  maxOutputTokens?: number;
}

export interface AiUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface StructuredGenerationResult<T> {
  data: T;
  provider: string;
  model: string;
  usage: AiUsage;
  latencyMs: number;
}

export interface AiProvider {
  readonly name: string;
  generateStructured<T>(
    request: StructuredGenerationRequest<T>,
  ): Promise<StructuredGenerationResult<T>>;
}
