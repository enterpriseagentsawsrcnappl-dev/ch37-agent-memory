import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../components/ui';

/** Renders a page inside the providers the app uses, with the router at `route`. */
export function renderAt(ui: ReactElement, route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

/** A fetch stub that answers by method and path. Unknown calls throw, so a test fails on unexpected requests. */
export function stubFetch(routes: Record<string, (init: RequestInit, url: string) => unknown>) {
  const calls: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method ?? 'GET').toUpperCase();
    const key = `${method} ${url.split('?')[0]}`;
    const handler = routes[key];
    if (!handler) throw new Error(`Unmocked request: ${key}`);
    const headers = { ...(init.headers as Record<string, string>) };
    calls.push({ method, url, headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const payload = handler(init, url);
    const status = payload instanceof Response ? payload.status : 200;
    if (payload instanceof Response) return payload;
    return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}
