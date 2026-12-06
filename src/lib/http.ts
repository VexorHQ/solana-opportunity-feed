export class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options?: { timeoutMs?: number; maxRetries?: number },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const maxRetries = options?.maxRetries ?? 1;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        const err = new ApiHttpError(`HTTP ${res.status} from ${new URL(url).hostname}`, res.status);
        // Do not retry auth / client errors
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          throw err;
        }
        throw err;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (err instanceof ApiHttpError && err.status >= 400 && err.status < 500 && err.status !== 429) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Request failed');
}
