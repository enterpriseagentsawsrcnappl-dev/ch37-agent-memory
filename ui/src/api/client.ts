import type { ErrorEnvelope } from './types';

/** Gateway scope. The API reads these headers; the request body never carries tenant or user. */
export interface Scope {
  tenantId: string;
  userId: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, envelope: Partial<ErrorEnvelope>) {
    super(envelope.message ?? `Request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = envelope.code ?? `http_${status}`;
  }
}

/** Turns any thrown value into one readable line for the page. */
export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) return `${err.message} (${err.code})`;
  if (err instanceof Error) return err.message;
  return 'Unexpected error';
}

/** Builds a same-origin URL with defined query params only. */
export function buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue;
    params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function scopeHeaders(scope: Scope): Record<string, string> {
  return { 'X-Tenant-Id': scope.tenantId, 'X-User-Id': scope.userId };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  scope?: Scope;
  signal?: AbortSignal;
}

/** One JSON request. Non-2xx responses become ApiError with the API's {code, message} envelope. */
export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.scope) Object.assign(headers, scopeHeaders(opts.scope));
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method ?? (body ? 'POST' : 'GET'),
    headers,
    body,
    signal: opts.signal,
  });
  const text = await res.text();
  const parsed: unknown = text ? safeJson(text) : null;
  if (!res.ok) {
    const env = parsed && typeof parsed === 'object' ? (parsed as Partial<ErrorEnvelope>) : {};
    throw new ApiError(res.status, env);
  }
  return parsed as T;
}
