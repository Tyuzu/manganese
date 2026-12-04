import { processMediaOnServer, type MediaServerProcessRequest, type MediaOperationResponse } from '../api/api';
import { notifyError } from '../errorHandling';

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
}

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 500);

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const retryable = options.shouldRetry?.(error) ?? true;
      if (!retryable || attempt === attempts) throw notifyError(error, 'Operation failed');
      await new Promise((resolve) => window.setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)));
    }
  }
  throw new Error('Retry operation exhausted');
}

export async function processMedia(payload: MediaServerProcessRequest): Promise<MediaOperationResponse> {
  return withRetry(() => processMediaOnServer(payload), {
    shouldRetry: (error) => typeof error === 'object' && error !== null && 'status' in error && ((error as { status?: number }).status ?? 0) >= 500,
  });
}
