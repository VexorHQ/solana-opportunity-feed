import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  appendScoreJournal,
  ScoreJournalEntry,
  SCORE_JOURNAL_KEY,
  summarizeScoreJournal,
} from '../lib/scoreJournal';
import { validateScoreJournal } from '../lib/storage';
import { OpportunityItem } from '../types';

function loadJournal(): ScoreJournalEntry[] {
  try {
    const raw = localStorage.getItem(SCORE_JOURNAL_KEY);
    return raw ? validateScoreJournal(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

/**
 * Records a bounded local forward journal (top markets, throttled in
 * appendScoreJournal) once main sources are ready. Local only; descriptive,
 * never an accuracy claim.
 */
export function useScoreJournal(items: OpportunityItem[], ready: boolean) {
  const [entries, setEntries] = useState<ScoreJournalEntry[]>(loadJournal);

  useEffect(() => {
    if (!ready || items.length === 0) return;
    setEntries((prev) => {
      const next = appendScoreJournal(prev, items, Date.now());
      if (next !== prev) {
        try {
          localStorage.setItem(SCORE_JOURNAL_KEY, JSON.stringify(next));
        } catch {
          /* best-effort */
        }
      }
      return next;
    });
  }, [items, ready]);

  const clearJournal = useCallback(() => {
    setEntries([]);
    try {
      localStorage.removeItem(SCORE_JOURNAL_KEY);
    } catch {
      /* best-effort */
    }
  }, []);

  const summary = useMemo(() => summarizeScoreJournal(entries), [entries]);
  return { entries, summary, clearJournal };
}
