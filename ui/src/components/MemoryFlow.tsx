import type { CSSProperties } from 'react';

interface FlowNode {
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
  layer: 'client' | 'api' | 'runtime' | 'platform' | 'data';
}

// Write path across the top row, read path along the bottom row (right to left).
const NODES: FlowNode[] = [
  { id: 'caller', label: 'Caller', sub: 'X-Tenant-Id, X-User-Id', x: 110, y: 80, layer: 'client' },
  { id: 'api', label: 'Memory API', sub: 'scope from headers only', x: 340, y: 80, layer: 'api' },
  { id: 'redact', label: 'Redact', sub: 'emails, IDs, cards, phones', x: 570, y: 80, layer: 'platform' },
  { id: 'store', label: 'Tier store', sub: 'short_term · long_term · episodic', x: 800, y: 80, layer: 'data' },
  { id: 'recall', label: 'Recall', sub: 'ranked by word overlap', x: 800, y: 230, layer: 'runtime' },
  { id: 'budget', label: 'Size budget', sub: 'budget_chars, then stop', x: 570, y: 230, layer: 'runtime' },
  { id: 'result', label: 'Untrusted items', sub: 'trusted: false', x: 340, y: 230, layer: 'client' },
];

const NODE_W = 170;
const NODE_H = 62;

const LAYER_CLASS: Record<FlowNode['layer'], string> = {
  client: 'node-client',
  api: 'node-api',
  runtime: 'node-runtime',
  platform: 'node-platform',
  data: 'node-data',
};

const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

interface Segment {
  from: string;
  to: string;
  delay: number;
}

const SEGMENTS: Segment[] = [
  { from: 'caller', to: 'api', delay: 0 },
  { from: 'api', to: 'redact', delay: 0.6 },
  { from: 'redact', to: 'store', delay: 1.2 },
  { from: 'store', to: 'recall', delay: 1.8 },
  { from: 'recall', to: 'budget', delay: 2.4 },
  { from: 'budget', to: 'result', delay: 3.0 },
];

/** Start and end points on the node edges for a segment between two nodes. */
export function edgePoints(a: FlowNode, b: FlowNode): { x1: number; y1: number; x2: number; y2: number } {
  if (a.y === b.y) {
    const dir = b.x > a.x ? 1 : -1;
    return { x1: a.x + (dir * NODE_W) / 2, y1: a.y, x2: b.x - (dir * NODE_W) / 2, y2: a.y };
  }
  const dir = b.y > a.y ? 1 : -1;
  return { x1: a.x, y1: a.y + (dir * NODE_H) / 2, x2: b.x, y2: b.y - (dir * NODE_H) / 2 };
}

/** Animated write and recall flow. Dots travel along each segment with CSS keyframes; reduced motion stops them. */
export function MemoryFlow() {
  return (
    <figure className="arch" aria-labelledby="memory-flow-caption">
      <svg viewBox="0 0 1000 300" role="img" aria-label="Memory write and recall flow" className="arch-svg">
        <defs>
          <linearGradient id="memory-flow-grad" x1="0" x2="1">
            <stop offset="0%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--good)" />
          </linearGradient>
        </defs>
        {SEGMENTS.map((s) => {
          const p = edgePoints(byId[s.from], byId[s.to]);
          return (
            <g key={`${s.from}-${s.to}`} data-testid="flow-segment">
              <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} className="flow-line" stroke="url(#memory-flow-grad)" />
              <g transform={`translate(${p.x1} ${p.y1})`}>
                <circle
                  r={5}
                  className="flow-dot"
                  style={{
                    '--dx': `${p.x2 - p.x1}px`,
                    '--dy': `${p.y2 - p.y1}px`,
                    animationDelay: `${s.delay}s`,
                  } as CSSProperties}
                />
              </g>
            </g>
          );
        })}
        {NODES.map((n) => (
          <g key={n.id} className={`arch-node ${LAYER_CLASS[n.layer]}`} transform={`translate(${n.x - NODE_W / 2} ${n.y - NODE_H / 2})`}>
            <rect width={NODE_W} height={NODE_H} rx={12} />
            <text x={NODE_W / 2} y={26} textAnchor="middle" className="node-label">{n.label}</text>
            <text x={NODE_W / 2} y={46} textAnchor="middle" className="node-sub">{n.sub}</text>
          </g>
        ))}
        <g transform="translate(40 268)">
          <text x={0} y={14} className="band-text">Write: caller, API, redact, store. Read: store, recall, size budget, untrusted items.</text>
        </g>
      </svg>
      <figcaption id="memory-flow-caption" className="muted small">
        A write is redacted before the tier store sees it. A recall reads only the caller&apos;s scope and stops at the size budget.
      </figcaption>
    </figure>
  );
}
