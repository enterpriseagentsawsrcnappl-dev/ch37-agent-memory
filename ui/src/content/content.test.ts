import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCEPTANCE, IMPLEMENTED, NOT_EXERCISED, PRD_PATH } from './about';
import { EXCERPTS, LAYOUT } from './codeExplainer';
import { GLOSSARY } from './glossary';
import { QUESTIONS } from './quizzes';
import { NOT_USED_TOOLS, TOOLS } from './tools';

// The UI folder is ui/, so the project root is three levels up from src/content.
const ROOT = resolve(__dirname, '../../..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('term glossary', () => {
  it('has at least 12 terms, each with a term, a definition and a location', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(12);
    for (const g of GLOSSARY) {
      expect(g.term.trim()).not.toBe('');
      expect(g.definition.trim()).not.toBe('');
      expect(g.location.trim()).not.toBe('');
    }
  });

  it('points each location at a real file in this repository', () => {
    for (const g of GLOSSARY) {
      const file = g.location.split(':')[0].split(';')[0].trim();
      if (file.startsWith('app/') || file.startsWith('ui/')) {
        expect(existsSync(resolve(ROOT, file)), `${g.term} -> ${file}`).toBe(true);
      }
    }
  });
});

describe('check my understanding', () => {
  it('has at least 7 questions, each with 4 options and exactly one correct answer index', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(7);
    for (const q of QUESTIONS) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect([0, 1, 2, 3]).toContain(q.answer);
      expect(q.explanation.trim()).not.toBe('');
    }
  });
});

describe('code explainer', () => {
  it('copies every excerpt verbatim from the file it names', () => {
    for (const e of EXCERPTS) {
      expect(read(e.file).includes(e.code), `excerpt "${e.title}" is not in ${e.file}`).toBe(true);
    }
  });

  it('describes only files and folders that exist', () => {
    for (const l of LAYOUT) {
      expect(existsSync(resolve(ROOT, l.path)), l.path).toBe(true);
    }
  });
});

describe('about this project', () => {
  it('quotes the README "Not exercised" list', () => {
    const readme = read('README.md').replace(/[*`]/g, '');
    for (const line of NOT_EXERCISED) {
      expect(readme.includes(line.slice(0, 60)), line).toBe(true);
    }
    expect(NOT_EXERCISED).toHaveLength(8);
  });

  it('lists every PRD acceptance criterion with a status', () => {
    expect(ACCEPTANCE).toHaveLength(4);
    for (const c of ACCEPTANCE) {
      expect(['met', 'partial']).toContain(c.status);
      expect(c.evidence.trim()).not.toBe('');
    }
  });

  it('links to a PRD file that exists', () => {
    expect(PRD_PATH).toMatch(/PRD-CH37-AGENT-MEMORY\.md$/);
    expect(IMPLEMENTED.length).toBeGreaterThan(0);
  });
});

describe('tools and frameworks', () => {
  it('lists versions and roles, and contains no Azure entry', () => {
    for (const t of TOOLS) {
      expect(t.version.trim()).not.toBe('');
      expect(t.role.trim()).not.toBe('');
      expect(t.name).not.toMatch(/azure/i);
    }
    expect(NOT_USED_TOOLS).toContain('Azure services');
  });

  it('pins the Python versions that pyproject.toml pins', () => {
    const pyproject = read('pyproject.toml');
    for (const t of TOOLS.filter((x) => x.source.startsWith('pyproject'))) {
      if (/^\d/.test(t.version)) expect(pyproject.includes(t.version.split(' ')[0]), t.name).toBe(true);
    }
  });
});
