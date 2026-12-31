import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderAt, stubFetch } from '../test/render';
import fixture from '../test/fixtures/openapi.json';
import { ApiReferencePage } from './ApiReferencePage';

// Every route decorator in app/main.py, read from the file so a new route cannot hide from this test.
const ROOT = resolve(__dirname, '../../..');
function routesInMainPy(): string[] {
  const src = readFileSync(resolve(ROOT, 'app/main.py'), 'utf8');
  const out: string[] = [];
  for (const m of src.matchAll(/@app\.(get|post|put|delete)\("([^"]+)"/g)) out.push(`${m[1].toUpperCase()} ${m[2]}`);
  return out;
}

describe('API reference page', () => {
  it('renders every operation in the real openapi.json shape', async () => {
    stubFetch({ 'GET /openapi.json': () => fixture });
    renderAt(<ApiReferencePage />, '/api');
    await screen.findByText(/operations\./);
    const rows = await screen.findAllByTestId('operation');
    expect(rows).toHaveLength(11);
    expect(screen.getByRole('link', { name: /Open Swagger UI/ })).toHaveAttribute('href', '/docs');
  });

  it('covers every route declared in app/main.py', async () => {
    stubFetch({ 'GET /openapi.json': () => fixture });
    renderAt(<ApiReferencePage />, '/api');
    await screen.findAllByTestId('operation');
    const declared = routesInMainPy();
    expect(declared.length).toBeGreaterThanOrEqual(11);
    const documented = new Set(Object.entries(fixture.paths).flatMap(([p, ms]) => Object.keys(ms).map((m) => `${m.toUpperCase()} ${p}`)));
    for (const route of declared) expect(documented.has(route), `${route} missing from openapi.json`).toBe(true);
  });

  it('shows method, path, summary, tags, request and response models', async () => {
    stubFetch({ 'GET /openapi.json': () => fixture });
    renderAt(<ApiReferencePage />, '/api');
    const rows = await screen.findAllByTestId('operation');
    const write = rows.find((r) => within(r).queryByText('POST') !== null && within(r).queryByText('/v1/memory/items') !== null)!;
    expect(within(write).getByText('POST')).toBeInTheDocument();
    expect(within(write).getByText('WriteIn')).toBeInTheDocument();
    expect(within(write).getByText(/201: MemoryItemOut/)).toBeInTheDocument();
  });

  it('filters operations and shows an empty state when nothing matches', async () => {
    stubFetch({ 'GET /openapi.json': () => fixture });
    renderAt(<ApiReferencePage />, '/api');
    await screen.findAllByTestId('operation');
    const input = screen.getByLabelText('Filter operations');
    fireEvent.change(input, { target: { value: 'retention' } });
    await waitFor(() => expect(screen.getAllByTestId('operation')).toHaveLength(3));
    fireEvent.change(input, { target: { value: 'zzz-no-match' } });
    expect(await screen.findByText('No operation matches')).toBeInTheDocument();
  });

  it('shows an error banner when openapi.json cannot be loaded', async () => {
    stubFetch({ 'GET /openapi.json': () => new Response(JSON.stringify({ code: 'x', message: 'no doc' }), { status: 500 }) });
    renderAt(<ApiReferencePage />, '/api');
    expect(await screen.findByRole('alert')).toHaveTextContent('no doc');
  });
});
