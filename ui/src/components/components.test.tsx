import { fireEvent, render, screen, act } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../test/render';
import { useAsync } from '../hooks/useAsync';
import { MemoryFlow, edgePoints } from './MemoryFlow';
import {
  BarRow,
  CountUp,
  EmptyState,
  ErrorBanner,
  Json,
  LoadMore,
  Modal,
  NotPermitted,
  PageHeader,
  Sparkline,
  Spinner,
  StatusPill,
  TabBar,
  ToastProvider,
  UntrustedLabel,
  useToast,
  Skeleton,
} from './ui';
import { Icon } from './icons';
import { formatApiError } from '../api/client';

function Toaster() {
  const toast = useToast();
  return <button onClick={() => toast('Saved', 'good')}>make toast</button>;
}

describe('ui primitives', () => {
  it('renders page header, status, empty and permission states', () => {
    renderAt(
      <div>
        <PageHeader title="T" subtitle="S" eyebrow="E" actions={<button>act</button>} />
        <StatusPill status="ready" />
        <StatusPill status="unknown_state" label="custom" />
        <EmptyState title="Empty" text="none" />
        <NotPermitted permission="x:read" />
        <NotPermitted />
        <UntrustedLabel />
        <Skeleton />
        <Spinner />
        <Json value={{ a: 1 }} />
      </div>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'T' })).toBeInTheDocument();
    expect(screen.getByText('ready')).toBeInTheDocument();
    expect(screen.getByText('custom')).toBeInTheDocument();
    expect(screen.getAllByText('Not permitted')).toHaveLength(2);
    expect(screen.getByText(/x:read/)).toBeInTheDocument();
    expect(screen.getByText('untrusted content')).toBeInTheDocument();
  });

  it('shows an error banner with a retry button, and nothing without an error', () => {
    const onRetry = vi.fn();
    const { container, unmount } = render(<ErrorBanner error={new Error('boom')} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
    unmount();
    const empty = render(<ErrorBanner error={null} />);
    expect(empty.container.innerHTML).toBe('');
    expect(container).toBeTruthy();
  });

  it('shows a toast after an action', () => {
    vi.useFakeTimers();
    renderAt(
      <ToastProvider>
        <Toaster />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'make toast' }));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Saved')).toBeNull();
    vi.useRealTimers();
  });

  it('runs a tab bar, a modal, load-more and a meter', () => {
    function Tabs() {
      const [tab, setTab] = useState<'a' | 'b'>('a');
      return (
        <>
          <TabBar<'a' | 'b'> label="demo" tabs={[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]} active={tab} onChange={setTab} />
          <span>{tab}</span>
        </>
      );
    }
    const onClose = vi.fn();
    renderAt(
      <div>
        <Tabs />
        <Modal open title="Dialog" onClose={onClose} footer={<span>foot</span>}>body</Modal>
        <LoadMore visible onClick={() => undefined} loading={false} />
        <LoadMore visible={false} onClick={() => undefined} loading={false} />
        <BarRow label="Used" value={3} max={10} display="3 / 10" tone="warn" />
        <BarRow label="Zero" value={1} max={0} display="0" />
        <CountUp value={42} />
        <Sparkline values={[1, 3, 2]} label="trend" />
        <Sparkline values={[]} label="none" />
      </div>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Beta' }));
    expect(screen.getByText('b')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Used' })).toHaveAttribute('aria-valuenow', '30');
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'trend' })).toBeInTheDocument();
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
  });

  it('renders icons and formats errors', () => {
    const { container } = render(<Icon name="check" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(formatApiError(undefined)).toBe('Unexpected error');
  });
});

describe('useAsync', () => {
  it('loads data, exposes errors, and reloads on demand', async () => {
    let calls = 0;
    function Probe() {
      const s = useAsync(async () => {
        calls += 1;
        if (calls === 1) throw new Error('first fails');
        return 'second works';
      }, []);
      return (
        <div>
          <span>{s.loading ? 'loading' : 'idle'}</span>
          <span>{s.error ? 'error' : 'no error'}</span>
          <span>{String(s.data)}</span>
          <button onClick={s.reload}>reload</button>
        </div>
      );
    }
    render(<Probe />);
    expect(await screen.findByText('error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    expect(await screen.findByText('second works')).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});

describe('memory flow diagram', () => {
  it('draws six animated segments between the six nodes', () => {
    renderAt(<MemoryFlow />, '/');
    expect(screen.getAllByTestId('flow-segment')).toHaveLength(6);
    expect(screen.getByRole('img', { name: 'Memory write and recall flow' })).toBeInTheDocument();
  });

  it('computes edge points for horizontal and vertical segments', () => {
    const a = { id: 'a', label: '', sub: '', x: 100, y: 80, layer: 'api' as const };
    const b = { id: 'b', label: '', sub: '', x: 300, y: 80, layer: 'api' as const };
    const c = { id: 'c', label: '', sub: '', x: 300, y: 230, layer: 'api' as const };
    expect(edgePoints(a, b)).toEqual({ x1: 185, y1: 80, x2: 215, y2: 80 });
    expect(edgePoints(b, c)).toEqual({ x1: 300, y1: 111, x2: 300, y2: 199 });
    expect(edgePoints(c, b)).toEqual({ x1: 300, y1: 199, x2: 300, y2: 111 });
  });
});
