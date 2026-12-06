import { AlertTriangle, WifiOff } from 'lucide-react';
import { SourceStatus } from '../types';
import { formatUtcTime } from '../lib/format';

interface SourceBannerProps {
  phoenixStatus: SourceStatus;
  jupiterStatus: SourceStatus;
}

export function SourceBanner({ phoenixStatus, jupiterStatus }: SourceBannerProps) {
  const issues = [phoenixStatus, jupiterStatus].filter(
    (s) => s.state === 'unavailable' || s.state === 'stale' || s.state === 'connecting',
  );

  if (issues.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {issues.map((src) => {
        const isUnavail = src.state === 'unavailable';
        return (
          <div key={src.source} className={`status-banner ${isUnavail ? 'error' : ''}`} role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {isUnavail ? <WifiOff size={16} /> : <AlertTriangle size={16} />}
              <div>
                <strong>
                  {src.label}{' '}
                  {isUnavail
                    ? 'unavailable'
                    : src.state === 'connecting'
                      ? 'loading'
                      : 'showing cached snapshot'}
                </strong>
                {' — '}
                <span>
                  {src.state === 'connecting'
                    ? src.expectedCount
                      ? `${src.itemCount} of ${src.expectedCount} markets received so far; list is not complete yet.`
                      : 'Waiting for the first complete response; list is not complete yet.'
                    : (src.errorMessage ??
                      (isUnavail
                        ? 'No live response received; no simulated data is shown.'
                        : `Cached at ${formatUtcTime(src.lastUpdatedAt)}.`))}
                </span>
              </div>
            </div>
            {src.lastUpdatedAt && (
              <span className="mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                Last valid: {formatUtcTime(src.lastUpdatedAt)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
