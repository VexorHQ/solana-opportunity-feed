import { NotebookPen, Trash2 } from 'lucide-react';
import { formatRelativeAge, formatSignedPct } from '../lib/format';
import { ScoreJournalSummary } from '../lib/scoreJournal';

/**
 * Forward score journal summary. Descriptive local history only — explicitly
 * not a backtest, win rate, or accuracy claim.
 */
export function ScoreJournal({
  summary,
  nowMs,
  onClear,
}: {
  summary: ScoreJournalSummary;
  nowMs: number;
  onClear: () => void;
}) {
  return (
    <section className="trader-tools" aria-label="Local score journal">
      <div className="tool-card">
        <div className="tool-head">
          <h3><NotebookPen size={15} /> Jurnal skor lokal (forward journal)</h3>
          {summary.entryCount > 0 && (
            <button type="button" className="seg-btn" onClick={onClear}>
              <Trash2 size={13} /> Hapus jurnal
            </button>
          )}
        </div>
        {summary.entryCount === 0 ? (
          <p className="tool-muted">
            Belum ada snapshot. Jurnal mencatat pasar terkuat feed utama secara berkala
            (terbatas, hanya di browser ini) sebagai fondasi validasi ke depan.
          </p>
        ) : (
          <>
            <div className="calc-out">
              <span>Snapshot <strong>{summary.entryCount}</strong></span>
              <span>Batch <strong>{summary.batchCount}</strong></span>
              <span>Pasar unik <strong>{summary.uniqueMarkets}</strong></span>
              <span>
                Rata-rata strength batch terakhir{' '}
                <strong>{summary.latestAvgStrength !== null ? summary.latestAvgStrength.toFixed(0) : '—'}</strong>
              </span>
              <span>
                Terakhir dicatat{' '}
                <strong>{summary.lastAt ? formatRelativeAge(summary.lastAt, nowMs) : '—'}</strong>
              </span>
            </div>
            {summary.moves.length > 0 ? (
              <div className="alert-list">
                {summary.moves.map((m) => (
                  <div key={m.itemId} className="heatmap-row">
                    <span>{m.title} · {m.captures}× tercatat</span>
                    <strong>
                      strength {m.firstStrength} → {m.latestStrength} · harga/odds{' '}
                      {m.unit === '%' ? formatSignedPct(m.primaryDelta, 2) : `${m.primaryDelta >= 0 ? '+' : ''}${m.primaryDelta.toFixed(1)} pp`}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="tool-muted">
                Pergerakan sejak snapshot pertama muncul setelah pasar yang sama tercatat
                minimal dua kali.
              </p>
            )}
          </>
        )}
        <p className="tool-muted">
          Jurnal lokal ini deskriptif saja — bukan backtest, bukan win rate, dan bukan bukti
          akurasi sinyal. Skor tetap heuristik penyaring peluang.
        </p>
      </div>
    </section>
  );
}
