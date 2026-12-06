import { Activity, BookOpen, GitCompare, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { SourceStatus } from '../types';
import { formatRelativeAge } from '../lib/format';

export type ActiveView = 'feed' | 'pairs' | 'methodology';

interface TopBarProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  phoenixStatus: SourceStatus;
  jupiterStatus: SourceStatus;
  pairCount: number;
  /** False while sources are still loading; pair count is not final yet. */
  pairsReady: boolean;
  onRefresh: () => void;
  isRefreshing: boolean;
  nowMs: number;
}

function StatusPill({ status, nowMs }: { status: SourceStatus; nowMs: number }) {
  const stateLabel =
    status.state === 'live'
      ? 'Live'
      : status.state === 'connecting'
        ? 'Connecting'
        : status.state === 'stale'
          ? 'Stale'
          : 'Unavailable';

  const age = status.lastUpdatedAt ? formatRelativeAge(status.lastUpdatedAt, nowMs) : '—';

  return (
    <div
      className="source-pill"
      title={status.errorMessage ?? `${status.label} (${status.transport}) · ${status.itemCount} markets`}
    >
      <span className={`source-dot ${status.state}`} />
      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{status.label}</span>
      <span className="mono" style={{ fontSize: 11 }}>
        {stateLabel}
        {status.itemCount > 0
          ? status.state === 'connecting' && status.expectedCount
            ? ` · ${status.itemCount}/${status.expectedCount}`
            : ` · ${status.itemCount}`
          : ''}
      </span>
      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        {age}
      </span>
    </div>
  );
}

export function TopBar({
  activeView,
  onChangeView,
  phoenixStatus,
  jupiterStatus,
  pairCount,
  pairsReady,
  onRefresh,
  isRefreshing,
  nowMs,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand-group">
        <div className="brand-mark" aria-hidden="true">
          <Activity size={16} />
        </div>
        <div>
          <div className="brand-title">Solana Opportunity Feed</div>
          <div className="brand-sub">Phoenix Perps vs. Jupiter Prediction · Deterministic Desk</div>
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Primary views">
        <button
          type="button"
          className={`nav-tab ${activeView === 'feed' ? 'active' : ''}`}
          onClick={() => onChangeView('feed')}
        >
          <SlidersHorizontal size={14} />
          Opportunity Feed
        </button>
        <button
          type="button"
          className={`nav-tab ${activeView === 'pairs' ? 'active' : ''}`}
          onClick={() => onChangeView('pairs')}
        >
          <GitCompare size={14} />
          Sentiment Pairs
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            ({pairsReady ? pairCount : '…'})
          </span>
        </button>
        <button
          type="button"
          className={`nav-tab ${activeView === 'methodology' ? 'active' : ''}`}
          onClick={() => onChangeView('methodology')}
        >
          <BookOpen size={14} />
          Methodology
        </button>
      </nav>

      <div className="status-rail">
        <StatusPill status={phoenixStatus} nowMs={nowMs} />
        <StatusPill status={jupiterStatus} nowMs={nowMs} />
        <button
          type="button"
          className="btn-icon"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh live market feeds"
        >
          <RefreshCw size={13} className={isRefreshing ? 'spin' : ''} />
          Refresh
        </button>
      </div>
    </header>
  );
}
