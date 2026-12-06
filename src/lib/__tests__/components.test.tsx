import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OnboardingBanner } from '../../components/OnboardingBanner';
import { ScoreJournal } from '../../components/ScoreJournal';
import { ExtraMarkets } from '../../components/ExtraMarkets';
import { summarizeScoreJournal } from '../scoreJournal';

/**
 * Light component tests via server rendering — no extra test dependencies.
 * They verify honest labels render; interactive behavior stays covered by
 * the pure-logic unit tests.
 */
describe('components (static render)', () => {
  it('onboarding explains score limits and unscored additional sources', () => {
    const html = renderToStaticMarkup(<OnboardingBanner />);
    expect(html).toContain('bukan prediksi pasti');
    expect(html).toContain('tidak diberi skor utama');
    expect(html).toContain('Mengerti, tutup');
  });

  it('score journal states it is not a backtest or accuracy proof', () => {
    const html = renderToStaticMarkup(
      <ScoreJournal summary={summarizeScoreJournal([])} nowMs={0} onClear={() => {}} />,
    );
    expect(html).toContain('Jurnal skor lokal');
    expect(html).toContain('bukan backtest');
    expect(html).toContain('bukan bukti');
  });

  it('additional markets panel labels items unscored and Velocity CORS honestly', () => {
    const empty = { items: [], state: 'unavailable' as const, lastUpdatedAt: null, errorMessage: 'Failed to fetch' };
    const html = renderToStaticMarkup(
      <ExtraMarkets
        items={[]}
        extra={{ velocity: empty, raydium: empty, meteoraDlmm: empty, meteoraDamm: empty }}
        spot={{ spots: [], state: 'unavailable', lastUpdatedAt: null, errorMessage: 'down' }}
        nowMs={0}
        searchQuery=""
        watchlist={new Set()}
        onToggleWatchlist={() => {}}
        minLiquidityUsd={0}
        minVolumeUsd={0}
      />,
    );
    expect(html).toContain('tidak diberi skor peluang utama');
    expect(html).toContain('no CORS header');
    expect(html).toContain('Export CSV (0)');
  });
});
