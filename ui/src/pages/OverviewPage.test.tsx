import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderAt, stubFetch } from '../test/render';
import { HighlightRedactions, OverviewPage, countRedactions } from './OverviewPage';

const health = { status: 'ok', model: 'offline', store: 'postgres', aws_adapters: { dynamodb: false, s3_archive: false } };

function storedItem(content: string, tier = 'long_term') {
  return { id: '11111111-2222-3333-4444-555555555555', tier, kind: 'note', content, provenance: {}, created_at: '2026-12-31T00:00:00Z', expires_at: null };
}

describe('overview page: write and recall', () => {
  it('shows the stored text with redactions highlighted, and sends scope as headers', async () => {
    const { calls } = stubFetch({
      'GET /health/ready': () => health,
      'POST /v1/memory/items': (init) => {
        const body = JSON.parse(String(init.body)) as { content: string };
        expect(body.content).toContain('demo.person@example.com');
        return storedItem('Prefers email at [REDACTED_EMAIL] and account [REDACTED_ID]');
      },
    });
    renderAt(<OverviewPage />, '/');
    await waitFor(() => expect(screen.getByText('ok')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Save to memory' }));
    expect(await screen.findByText(/2 identifiers replaced before storage/)).toBeInTheDocument();
    expect(screen.getAllByText('[REDACTED_EMAIL]').length).toBeGreaterThan(0);
    const write = calls.find((c) => c.method === 'POST')!;
    expect(write.headers['X-Tenant-Id']).toBe('tenant-demo');
    expect(write.headers['X-User-Id']).toBe('user-001');
    expect(write.body).toEqual({ tier: 'long_term', kind: 'note', content: 'Prefers email at demo.person@example.com and account ACC-100001' });
  });

  it('recalls items and marks them untrusted', async () => {
    stubFetch({
      'GET /health/ready': () => health,
      'POST /v1/memory/recall': () => ({
        items: [{ ...storedItem('Prefers a weekly summary email [REDACTED_EMAIL]'), relevance: 1, trusted: false }],
        used_chars: 44,
        budget_chars: 600,
      }),
    });
    renderAt(<OverviewPage />, '/');
    fireEvent.click(screen.getByRole('button', { name: 'Recall' }));
    expect(await screen.findByText(/trusted: false/)).toBeInTheDocument();
    expect(screen.getByText('untrusted content')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Budget used' })).toHaveAttribute('aria-valuenow', '7');
  });

  it('shows an empty state when recall finds nothing', async () => {
    stubFetch({
      'GET /health/ready': () => health,
      'POST /v1/memory/recall': () => ({ items: [], used_chars: 0, budget_chars: 600 }),
    });
    renderAt(<OverviewPage />, '/');
    fireEvent.click(screen.getByRole('button', { name: 'Recall' }));
    expect(await screen.findByText('Nothing matched')).toBeInTheDocument();
  });

  it('reports a failed write as not saved', async () => {
    stubFetch({
      'GET /health/ready': () => health,
      'POST /v1/memory/items': () => new Response(JSON.stringify({ code: 'store_unavailable', message: 'nothing was reported as saved' }), { status: 503 }),
    });
    renderAt(<OverviewPage />, '/');
    fireEvent.click(screen.getByRole('button', { name: 'Save to memory' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('store_unavailable');
  });

  it('shows the health cards from /health/ready', async () => {
    stubFetch({ 'GET /health/ready': () => health });
    renderAt(<OverviewPage />, '/');
    await waitFor(() => expect(screen.getByText('postgres')).toBeInTheDocument());
    const store = screen.getByText('Store').closest('section')!;
    expect(within(store).getByText('postgres')).toBeInTheDocument();
  });

  it('sends a recall budget only when one is typed', async () => {
    const { calls } = stubFetch({
      'GET /health/ready': () => health,
      'POST /v1/memory/recall': () => ({ items: [], used_chars: 0, budget_chars: 600 }),
    });
    renderAt(<OverviewPage />, '/');
    fireEvent.change(screen.getByLabelText(/Size budget/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recall' }));
    await screen.findByText('Nothing matched');
    expect(calls.find((c) => c.url.includes('recall'))!.body).toEqual({ query: 'email', budget_chars: undefined });
  });

  it('counts and highlights redaction tokens in stored text', () => {
    expect(countRedactions('a [REDACTED_EMAIL] b [REDACTED_ID] c')).toBe(2);
    expect(countRedactions('plain text')).toBe(0);
    const { container } = render(<p><HighlightRedactions text="x [REDACTED_CARD] y" /></p>);
    expect(container.querySelector('mark.redact-token')?.textContent).toBe('[REDACTED_CARD]');
  });
});
