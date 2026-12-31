import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, buildUrl, formatApiError, safeJson, scopeHeaders } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('client helpers', () => {
  it('builds URLs with defined query params only', () => {
    expect(buildUrl('/x')).toBe('/x');
    expect(buildUrl('/x', { a: 1, b: undefined, c: '' })).toBe('/x?a=1');
  });

  it('turns any thrown value into one readable line', () => {
    expect(formatApiError(new ApiError(503, { code: 'store_unavailable', message: 'down' }))).toBe('down (store_unavailable)');
    expect(formatApiError(new Error('plain'))).toBe('plain');
    expect(formatApiError('oops')).toBe('Unexpected error');
  });

  it('keeps text that is not JSON', () => {
    expect(safeJson('{"a":1}')).toEqual({ a: 1 });
    expect(safeJson('not json')).toBe('not json');
  });

  it('sends the scope as gateway headers', () => {
    expect(scopeHeaders({ tenantId: 't', userId: 'u' })).toEqual({ 'X-Tenant-Id': 't', 'X-User-Id': 'u' });
  });
});

describe('api()', () => {
  it('returns parsed JSON and sends the scope headers on a POST', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await api<{ ok: boolean }>('/v1/memory/items', { scope: { tenantId: 'a', userId: 'b' }, body: { x: 1 } });
    expect(out).toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-Tenant-Id']).toBe('a');
    expect(init.body).toBe('{"x":1}');
  });

  it('throws ApiError with the API code for an error envelope', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'unauthenticated', message: 'headers required' }), { status: 401 })));
    await expect(api('/v1/memory/recall', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
  });

  it('falls back to an http code when the error body is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    const err = await api('/health/ready').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('http_500');
  });

  it('returns null for an empty success body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })));
    expect(await api('/x')).toBeNull();
  });
});
