import { Card, PageHeader, StatusPill } from '../../components/ui';
import { ACCEPTANCE, IMPLEMENTED, NOT_EXERCISED, NOT_USED, PRD_PATH, PURPOSE } from '../../content/about';

export function AboutPage() {
  const met = ACCEPTANCE.filter((c) => c.status === 'met').length;
  return (
    <>
      <PageHeader
        eyebrow="Knowledge Base"
        title="About this Project"
        subtitle="What the project is, what it does, what it leaves out, and how the PRD's acceptance criteria stand."
      />
      <div className="grid grid-2">
        <Card title="Purpose" delay={40}>
          <p>{PURPOSE}</p>
          <p>
            PRD: <code>{PRD_PATH}</code> (PRD-CH37-AGENT-MEMORY, in the Volume 7 PRDs folder)
          </p>
        </Card>
        <Card title="Acceptance criteria" delay={80} aside={<StatusPill status="PASS" label={`${met} of ${ACCEPTANCE.length} met offline`} />}>
          <ul className="criteria">
            {ACCEPTANCE.map((c) => (
              <li key={c.criterion} className="criterion">
                <StatusPill status={c.status === 'met' ? 'approved' : 'pending'} label={c.status} />
                <div>
                  <strong>{c.criterion}</strong>
                  <p className="small muted">{c.evidence}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className="grid grid-2">
        <Card title="What is implemented" delay={120}>
          <ul className="notice-list">
            {IMPLEMENTED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
        <Card title="Not exercised" delay={160} aside={<span className="muted small">quoted from the README</span>}>
          <ul className="notice-list">
            {NOT_EXERCISED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Not used" delay={200}>
        <ul className="notice-list">
          {NOT_USED.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
