import { useMemo, useState } from 'react';
import { GLOSSARY } from '../../content/glossary';
import { Card, EmptyState, PageHeader } from '../../components/ui';

export function GlossaryPage() {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GLOSSARY;
    return GLOSSARY.filter((g) => `${g.term} ${g.definition} ${g.location}`.toLowerCase().includes(q));
  }, [query]);

  return (
    <>
      <PageHeader
        eyebrow="Knowledge Base"
        title="Term glossary"
        subtitle={`${GLOSSARY.length} terms from this project, each with the file and symbol where it lives.`}
      />
      <div className="search-box">
        <input
          type="search"
          aria-label="Search terms"
          placeholder="Search terms, definitions or files"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <Card>
        {entries.length === 0 && <EmptyState title="No term matches" icon="search" />}
        <dl className="glossary">
          {entries.map((g) => (
            <div className="term" key={g.term}>
              <dt>{g.term}</dt>
              <dd>{g.definition}</dd>
              <dd className="where">Where: <code>{g.location}</code></dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}
