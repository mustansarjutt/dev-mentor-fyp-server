export type AiProviderErrorKind =
  | 'rate_limit'
  | 'timeout'
  | 'server'
  | 'invalid_output'
  | 'refusal'
  | 'bad_request'
  | 'auth';

const RETRYABLE_KINDS: ReadonlySet<AiProviderErrorKind> = new Set([
  'rate_limit',
  'timeout',
  'server',
  'invalid_output',
]);

export class AiProviderError extends Error {
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    readonly kind: AiProviderErrorKind,
    message: string,
    options: { retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'AiProviderError';
    this.retryable = RETRYABLE_KINDS.has(kind);
    this.retryAfterMs = options.retryAfterMs;
  }
}
