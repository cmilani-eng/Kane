import type { MatchSummaryPayload } from '../../database/matchSummary';
import { difficultyCopy, speciesName, t } from '../../i18n';
import { formatMatchClock } from './matchClock';

export type MatchLineRow = Pick<
  MatchSummaryPayload,
  'won' | 'species' | 'difficulty' | 'durationMs' | 'mode'
>;

/** One row of a recent-matches list. A friend match has no computer level to show. */
export function matchLineText(row: MatchLineRow): string {
  return t('stats.matchLine', {
    result: row.won ? t('stats.win') : t('stats.loss'),
    species: speciesName(row.species),
    difficulty: row.mode === 'pvp' ? t('stats.friendMatch') : difficultyCopy(row.difficulty).label,
    clock: formatMatchClock(row.durationMs),
  });
}
