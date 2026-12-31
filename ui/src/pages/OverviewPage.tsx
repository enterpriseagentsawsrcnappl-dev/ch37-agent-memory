import { useState, type FormEvent } from 'react';
import { api, type Scope } from '../api/client';
import type { Health, MemoryItem, RecallResult, Tier } from '../api/types';
import { TIERS } from '../api/types';
import { MemoryFlow } from '../components/MemoryFlow';
import { BarRow, Card, EmptyState, ErrorBanner, PageHeader, Spinner, StatusPill, UntrustedLabel, useToast } from '../components/ui';
import { useAsync } from '../hooks/useAsync';

const REDACTION_TOKEN = /(\[REDACTED_[A-Z]+\])/g;
const DEFAULT_BUDGET = 600;

/** Renders stored text with each redaction token highlighted. Text stays plain: React escapes it. */
export function HighlightRedactions({ text }: { text: string }) {
  const parts = text.split(REDACTION_TOKEN);
  return (
    <>
      {parts.map((part, i) =>
        REDACTION_TOKEN.test(part) ? (
          <mark key={i} className="redact-token">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** Counts the redaction tokens the API put into stored text. */
export function countRedactions(text: string): number {
  return (text.match(REDACTION_TOKEN) ?? []).length;
}

function ScopeFields({ scope, onChange }: { scope: Scope; onChange: (s: Scope) => void }) {
  return (
    <div className="form-grid">
      <label className="field">
        <span>Tenant (X-Tenant-Id)</span>
        <input value={scope.tenantId} onChange={(e) => onChange({ ...scope, tenantId: e.target.value })} maxLength={64} />
      </label>
      <label className="field">
        <span>User (X-User-Id)</span>
        <input value={scope.userId} onChange={(e) => onChange({ ...scope, userId: e.target.value })} maxLength={64} />
      </label>
    </div>
  );
}

function WritePanel({ scope }: { scope: Scope }) {
  const toast = useToast();
  const [tier, setTier] = useState<Tier>('long_term');
  const [content, setContent] = useState('Prefers email at demo.person@example.com and account ACC-100001');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{ typed: string; item: MemoryItem } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const item = await api<MemoryItem>('/v1/memory/items', {
        method: 'POST',
        scope,
        body: { tier, kind: 'note', content },
      });
      setResult({ typed: content, item });
      toast('Saved. The stored text is shown below.', 'good');
    } catch (err) {
      setResult(null);
      setError(err);
      toast('Not saved. The API did not report a write.', 'bad');
    } finally {
      setBusy(false);
    }
  }

  const redactions = result ? countRedactions(result.item.content) : 0;

  return (
    <Card title="1. Write a memory item" delay={60}>
      <form onSubmit={submit} aria-label="Write memory">
        <div className="form-grid">
          <label className="field">
            <span>Tier</span>
            <select value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
              {TIERS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field span-2">
            <span>Text to remember (max 2000 characters)</span>
            <textarea rows={3} value={content} maxLength={2000} onChange={(e) => setContent(e.target.value)} required />
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button type="submit" className="btn btn-primary" disabled={busy || content.trim() === ''}>
            {busy ? <Spinner label="Saving" /> : 'Save to memory'}
          </button>
          <span className="hint">Identifiers and emails are redacted by the API before storage.</span>
        </div>
      </form>
      <ErrorBanner error={error} />
      {result && (
        <div className="redaction-compare" aria-live="polite">
          <div className="redact-col">
            <p className="eyebrow">Typed (raw input)</p>
            <p className="raw-text">{result.typed}</p>
          </div>
          <div className="redact-arrow" aria-hidden="true">redacted by the API</div>
          <div className="redact-col">
            <p className="eyebrow">Stored ({result.item.tier}, id {result.item.id.slice(0, 8)}…)</p>
            <p className="stored-text"><HighlightRedactions text={result.item.content} /></p>
            <p className="small muted">
              {redactions === 0
                ? 'No identifiers matched; the text was stored as typed.'
                : `${redactions} identifier${redactions === 1 ? '' : 's'} replaced before storage.`}
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

function RecallPanel({ scope }: { scope: Scope }) {
  const [query, setQuery] = useState('email');
  const [budget, setBudget] = useState(String(DEFAULT_BUDGET));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<RecallResult | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const budgetChars = budget.trim() === '' ? undefined : Number(budget);
      setResult(
        await api<RecallResult>('/v1/memory/recall', {
          method: 'POST',
          scope,
          body: { query, budget_chars: budgetChars },
        }),
      );
    } catch (err) {
      setResult(null);
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="2. Recall by query" delay={120}>
      <form onSubmit={submit} aria-label="Recall memory">
        <div className="form-grid">
          <label className="field span-2">
            <span>Query</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={500} required />
          </label>
          <label className="field">
            <span>Size budget (characters, 50 to 5000)</span>
            <input type="number" min={50} max={5000} value={budget} onChange={(e) => setBudget(e.target.value)} />
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button type="submit" className="btn btn-primary" disabled={busy || query.trim() === ''}>
            {busy ? <Spinner label="Recalling" /> : 'Recall'}
          </button>
        </div>
      </form>
      <ErrorBanner error={error} />
      {result && result.items.length === 0 && (
        <EmptyState title="Nothing matched" text="No live item shares a word with the query in this scope." icon="search" />
      )}
      {result && result.items.length > 0 && (
        <>
          <BarRow
            label="Budget used"
            value={result.used_chars}
            max={result.budget_chars}
            display={`${result.used_chars} / ${result.budget_chars} chars`}
            tone="accent"
          />
          <ul className="recall-list">
            {result.items.map((item) => (
              <li key={item.id} className="recall-item">
                <div className="row spread">
                  <span className="row">
                    <StatusPill status={item.tier} label={item.tier} />
                    <span className="chip chip-muted">relevance {item.relevance}</span>
                  </span>
                  <UntrustedLabel />
                </div>
                <p className="recall-text">{item.content}</p>
                <p className="small muted">trusted: {String(item.trusted)} · kind {item.kind}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function OverviewPage() {
  const [scope, setScope] = useState<Scope>({ tenantId: 'tenant-demo', userId: 'user-001' });
  const health = useAsync(() => api<Health>('/health/ready'), []);

  const cards = [
    { label: 'Service', value: health.data?.status ?? (health.error ? 'unavailable' : '...'), hint: 'GET /health/ready' },
    { label: 'Store', value: health.data?.store ?? '...', hint: 'postgres when MEMORY_DATABASE_URL is set' },
    { label: 'Model', value: health.data?.model ?? '...', hint: 'offline is the deterministic default' },
    {
      label: 'AWS adapters',
      value: health.data ? (health.data.aws_adapters.dynamodb || health.data.aws_adapters.s3_archive ? 'on' : 'off') : '...',
      hint: 'DynamoDB and S3 are used only when configured',
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Chapter 37"
        title="Scoped agent memory"
        subtitle="Write a memory item, watch it redacted before storage, then recall it. Every call is limited to the tenant and user below."
      />
      <div className="grid grid-4">
        {cards.map((c, i) => (
          <Card key={c.label} className="kpi" delay={i * 60}>
            <p className="kpi-label">{c.label}</p>
            <p className="kpi-value">{health.loading && !health.data ? <Spinner label="Loading" /> : c.value}</p>
            <p className="kpi-hint">{c.hint}</p>
          </Card>
        ))}
      </div>
      {health.error !== null && <ErrorBanner error={health.error} onRetry={health.reload} />}

      <Card title="How a memory item moves" delay={150}>
        <MemoryFlow />
      </Card>

      <Card title="Scope" delay={180} aside={<span className="muted small">sent as gateway headers, never in the body</span>}>
        <ScopeFields scope={scope} onChange={setScope} />
      </Card>

      <div className="two-col">
        <WritePanel scope={scope} />
        <RecallPanel scope={scope} />
      </div>
    </>
  );
}
