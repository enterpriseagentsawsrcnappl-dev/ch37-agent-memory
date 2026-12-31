import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GLOSSARY } from '../../content/glossary';
import { TOOLS } from '../../content/tools';
import { renderAt } from '../../test/render';
import { AboutPage } from './AboutPage';
import { CodeExplainerPage } from './CodeExplainerPage';
import { GlossaryPage } from './GlossaryPage';
import { ToolsFrameworksPage } from './ToolsFrameworksPage';

describe('term glossary page', () => {
  it('lists every term with its definition and location', () => {
    renderAt(<GlossaryPage />, '/knowledge/glossary');
    for (const g of GLOSSARY) expect(screen.getByText(g.term)).toBeInTheDocument();
    expect(screen.getAllByText(/Where:/)).toHaveLength(GLOSSARY.length);
  });

  it('filters by term and shows an empty state', () => {
    renderAt(<GlossaryPage />, '/knowledge/glossary');
    fireEvent.change(screen.getByLabelText('Search terms'), { target: { value: 'purge' } });
    expect(screen.getByText('Purge')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search terms'), { target: { value: 'zzzz' } });
    expect(screen.getByText('No term matches')).toBeInTheDocument();
  });
});

describe('about this project page', () => {
  it('shows the purpose, the README not-exercised list and each acceptance status', () => {
    renderAt(<AboutPage />, '/knowledge/about');
    expect(screen.getByText(/Chapter 37/)).toBeInTheDocument();
    expect(screen.getByText(/Live compose run/)).toBeInTheDocument();
    expect(screen.getByText('partial')).toBeInTheDocument();
    expect(screen.getAllByText('met').length).toBe(3);
    expect(screen.getByText('Vector search', { exact: false })).toBeInTheDocument();
  });
});

describe('tools and frameworks page', () => {
  it('shows every tool and filters by group', () => {
    renderAt(<ToolsFrameworksPage />, '/knowledge/tools');
    expect(document.querySelectorAll('.tool-card h2')).toHaveLength(TOOLS.length);
    fireEvent.click(screen.getByRole('button', { name: 'Testing' }));
    expect(screen.getByRole('button', { name: 'Testing' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelectorAll('.tool-card h2')).toHaveLength(TOOLS.filter((t) => t.group === 'Testing').length);
    expect(screen.queryByText(/Azure/i, { selector: 'h2' })).toBeNull();
  });
});

describe('code explainer page', () => {
  it('switches between layout, request flow and excerpts', () => {
    renderAt(<CodeExplainerPage />, '/knowledge/code');
    expect(screen.getByRole('list', { name: 'File layout' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Request flow' }));
    expect(screen.getByText('Write: POST /v1/memory/items')).toBeInTheDocument();
    expect(screen.getByText('Recall: POST /v1/memory/recall')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Code excerpts' }));
    const snippets = document.querySelectorAll('pre.snippet');
    expect(snippets.length).toBeGreaterThanOrEqual(8);
    expect(within(document.body).getByText('Redaction runs in order, before anything is stored')).toBeInTheDocument();
  });
});
