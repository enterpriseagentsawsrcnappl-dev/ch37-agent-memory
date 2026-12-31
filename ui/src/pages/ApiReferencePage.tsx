import { useState } from 'react';
import { api } from '../api/client';
import type { OpenApiDocument } from '../api/types';
import { Card, EmptyState, ErrorBanner, PageHeader, Skeleton } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import {
  filterOperations,
  flattenOperations,
  groupByTag,
  requestSchemaName,
  responseSchemaNames,
  type FlatOperation,
} from '../lib/openapi';

function OperationRow({ item }: { item: FlatOperation }) {
  const request = requestSchemaName(item.op);
  const responses = responseSchemaNames(item.op);
  return (
    <li className="op-row" data-testid="operation">
      <div className="op-head">
        <span className={`method method-${item.method.toLowerCase()}`}>{item.method}</span>
        <code className="op-path">{item.path}</code>
      </div>
      <p className="op-summary">{item.op.summary ?? 'No summary'}</p>
      <dl className="op-meta">
        <dt>Tags</dt>
        <dd>{(item.op.tags ?? []).join(', ') || 'none'}</dd>
        <dt>Request model</dt>
        <dd>{request ?? 'no body'}</dd>
        <dt>Responses</dt>
        <dd>{responses.map(([code, name]) => `${code}: ${name}`).join(' · ')}</dd>
      </dl>
    </li>
  );
}

export function ApiReferencePage() {
  const doc = useAsync(() => api<OpenApiDocument>('/openapi.json'), []);
  const [query, setQuery] = useState('');

  if (doc.loading && !doc.data) {
    return (
      <>
        <PageHeader title="API reference" />
        <Card><Skeleton lines={4} /></Card>
      </>
    );
  }
  if (doc.error !== null || !doc.data) {
    return (
      <>
        <PageHeader title="API reference" />
        <ErrorBanner error={doc.error} onRetry={doc.reload} />
      </>
    );
  }

  const all = flattenOperations(doc.data);
  const visible = filterOperations(all, query);
  const groups = groupByTag(visible);

  return (
    <>
      <PageHeader
        eyebrow="Generated from /openapi.json"
        title="API reference"
        subtitle={`${doc.data.info.title}, version ${doc.data.info.version}. ${all.length} operations.`}
        actions={
          <a className="btn btn-primary" href="/docs" target="_blank" rel="noreferrer">
            Open Swagger UI (/docs)
          </a>
        }
      />
      <div className="search-box">
        <input
          type="search"
          aria-label="Filter operations"
          placeholder="Filter by method, path, tag or summary"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {groups.length === 0 && <EmptyState title="No operation matches" icon="search" />}
      {groups.map(([tag, items], i) => (
        <Card key={tag} title={`${tag} (${items.length})`} delay={i * 50}>
          <ul className="op-list">
            {items.map((item) => (
              <OperationRow key={`${item.method} ${item.path}`} item={item} />
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}
