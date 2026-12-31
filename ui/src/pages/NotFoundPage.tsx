import { Link } from 'react-router-dom';
import { Card, EmptyState, PageHeader } from '../components/ui';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" />
      <Card>
        <EmptyState title="Nothing here" text="The page you asked for is not part of this project." icon="x" />
        <p className="muted"><Link to="/">Back to the overview</Link></p>
      </Card>
    </>
  );
}
