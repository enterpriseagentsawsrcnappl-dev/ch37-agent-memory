import { screen, within } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { NAV_GROUPS, LEARN_ITEM } from './components/AppShell';
import { ToastProvider } from './components/ui';
import fixture from './test/fixtures/openapi.json';
import { stubFetch } from './test/render';

function renderApp(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('left menu', () => {
  it('lists Overview and API reference first, Knowledge Base next, Check My Understanding at the bottom', () => {
    renderApp('/');
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const labels = within(nav).getAllByRole('link').map((a) => a.textContent);
    expect(labels).toEqual(['Overview', 'API reference', 'Term glossary', 'About this Project', 'Tools & Frameworks', 'Code explainer']);
    const footer = document.querySelector('.nav-footer')!;
    expect(within(footer as HTMLElement).getByRole('link', { name: LEARN_ITEM.label })).toBeInTheDocument();
    expect(NAV_GROUPS.map((g) => g.label)).toEqual(['Memory', 'Knowledge Base']);
  });
});

describe('routing', () => {
  const routes: { to: string; heading: RegExp }[] = [
    { to: '/', heading: /Scoped agent memory/ },
    { to: '/api', heading: /^API reference$/ },
    { to: '/knowledge/glossary', heading: /^Term glossary$/ },
    { to: '/knowledge/about', heading: /^About this Project$/ },
    { to: '/knowledge/tools', heading: /^Tools & Frameworks$/ },
    { to: '/knowledge/code', heading: /^Code explainer$/ },
    { to: '/learn', heading: /^Check My Understanding$/ },
  ];

  for (const r of routes) {
    it(`renders the page for ${r.to}`, async () => {
      stubFetch({
        'GET /health/ready': () => ({ status: 'ok', model: 'offline', store: 'memory', aws_adapters: { dynamodb: false, s3_archive: false } }),
        'GET /openapi.json': () => fixture,
      });
      renderApp(r.to);
      expect((await screen.findAllByRole('heading', { level: 1 })).some((h) => r.heading.test(h.textContent ?? ''))).toBe(true);
      cleanup();
    });
  }

  it('shows a not-found page for an unknown route', () => {
    renderApp('/no/such/page');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  });
});
