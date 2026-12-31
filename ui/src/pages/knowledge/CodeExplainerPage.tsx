import { useState } from 'react';
import { EXCERPTS, LAYOUT, RECALL_FLOW, WRITE_FLOW, type FlowStep } from '../../content/codeExplainer';
import { Card, PageHeader, TabBar } from '../../components/ui';

type TabId = 'layout' | 'flow' | 'excerpts';

function Steps({ title, steps }: { title: string; steps: FlowStep[] }) {
  return (
    <section>
      <h3>{title}</h3>
      <ol className="flow-steps">
        {steps.map((s, i) => (
          <li key={s.label} style={{ animationDelay: `${i * 80}ms` }}>
            <span className="step-index">{i + 1}</span>
            <div>
              <strong>{s.label}</strong>
              <p className="small muted">{s.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function CodeExplainerPage() {
  const [tab, setTab] = useState<TabId>('layout');
  return (
    <>
      <PageHeader
        eyebrow="Knowledge Base"
        title="Code explainer"
        subtitle="The code layout, the request flow, and short excerpts copied from the real files."
      />
      <TabBar<TabId>
        label="Code explainer sections"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'layout', label: 'File layout' },
          { id: 'flow', label: 'Request flow' },
          { id: 'excerpts', label: 'Code excerpts' },
        ]}
      />
      <Card delay={40}>
        {tab === 'layout' && (
          <ul className="notice-list" aria-label="File layout">
            {LAYOUT.map((l) => (
              <li key={l.path}>
                <span className="file-path">{l.path}</span> {l.purpose}
              </li>
            ))}
          </ul>
        )}
        {tab === 'flow' && (
          <div className="two-col">
            <Steps title="Write: POST /v1/memory/items" steps={WRITE_FLOW} />
            <Steps title="Recall: POST /v1/memory/recall" steps={RECALL_FLOW} />
          </div>
        )}
        {tab === 'excerpts' && (
          <div className="explainer-body">
            {EXCERPTS.map((e) => (
              <section key={`${e.file}-${e.title}`}>
                <h3>{e.title}</h3>
                <p className="small"><span className="file-path">{e.file}</span></p>
                <pre className="snippet">{e.code}</pre>
              </section>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
