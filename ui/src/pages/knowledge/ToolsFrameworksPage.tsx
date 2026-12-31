import { useState } from 'react';
import { NOT_USED_TOOLS, TOOLS, type ToolGroup } from '../../content/tools';
import { Card, PageHeader } from '../../components/ui';

const GROUPS: ('All' | ToolGroup)[] = ['All', 'Backend', 'Data', 'Infrastructure', 'Frontend', 'Testing'];

export function ToolsFrameworksPage() {
  const [group, setGroup] = useState<'All' | ToolGroup>('All');
  const shown = group === 'All' ? TOOLS : TOOLS.filter((t) => t.group === group);
  return (
    <>
      <PageHeader
        eyebrow="Knowledge Base"
        title="Tools & Frameworks"
        subtitle={`${TOOLS.length} tools, libraries and services with the version pinned in this repository and the role each plays.`}
      />
      <div className="chips" role="group" aria-label="Filter by group">
        {GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            className={`filter-chip ${group === g ? 'filter-chip-active' : ''}`}
            aria-pressed={group === g}
            onClick={() => setGroup(g)}
          >
            {g}
          </button>
        ))}
      </div>
      <div className="tool-grid" style={{ marginTop: 14 }}>
        {shown.map((t, i) => (
          <Card key={t.name} className="tool-card" delay={i * 30}>
            <p className="eyebrow">{t.group}</p>
            <h2 style={{ fontSize: '1.05rem' }}>{t.name}</h2>
            <p className="version">{t.version}</p>
            <p>{t.role}</p>
            <p className="small muted">Source: {t.source}</p>
          </Card>
        ))}
      </div>
      <Card title="Not used by this project" delay={200}>
        <p className="muted">{NOT_USED_TOOLS.join(', ')}.</p>
      </Card>
    </>
  );
}
