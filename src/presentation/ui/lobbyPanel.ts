/**
 * Friend lobby copy: status line plus setup, faction, map, difficulty and
 * match-length tips from match prefs. The lobby UI itself is ./lobbyCard.ts.
 */
import { loadMatchPrefs } from '../../database/matchPrefs';
import { loadMatchSummaries } from '../../database/matchSummary';
import {
  difficultyCopy,
  mapCopy,
  speciesCopy,
  speciesName,
  t,
} from '../../i18n';
import type { MessageKey } from '../../i18n/messages';
import type { SessionStatus } from '../../networking/lobbySession';

/** `reason` is a translation key from the session, shown instead of the status when set. */
export function lobbyStatusLine(status: SessionStatus, code: string | null, reason?: string): string {
  if (reason) return t(reason as MessageKey);
  switch (status) {
    case 'idle':
      return t('lobby.idle');
    case 'hosting':
      return t('lobby.hosting');
    case 'hosted':
      return t('lobby.hostedGuest');
    case 'joining':
      return t('lobby.joining', { code: code ?? '' });
    case 'joined':
      return t('lobby.joinedHost');
    case 'blocked':
      return t('lobby.codeShort');
  }
}

/**
 * Selected skirmish map tip — {label} · {blurb} (U+00B7) from match prefs.
 * Blurb may itself contain middots. Same en copy shape as menu map tip,
 * distinct key/surface (`lobby.mapTip` vs `menu.mapTip`). Distinct from
 * Last map · / Best map · / Map · w×h / Map · name / difficulty · blurb /
 * species motto / setup line.
 */
export function lobbyMapTipLine(): string {
  const map = mapCopy(loadMatchPrefs().mapId);
  return t('lobby.mapTip', { label: map.label, blurb: map.blurb });
}

/**
 * Selected faction motto tip — {name} · {blurb} (U+00B7) from match prefs.
 * Same en copy as pause species motto tip, distinct key/surface
 * (`lobby.factionTip` vs `pause.speciesMotto`). Distinct from Last · /
 * Favorite · / Map · / Objective · / Difficulty · / setup line.
 */
export function lobbyFactionTipLine(): string {
  const s = speciesCopy(loadMatchPrefs().species);
  return t('lobby.factionTip', { name: s.name, blurb: s.motto });
}

/**
 * Selected difficulty tip — {label} · {blurb} (U+00B7) from match prefs.
 * Blurb may itself contain middots. Same en copy as pause difficulty tip,
 * distinct key/surface (`lobby.difficultyTip` vs `pause.difficultyTip`).
 * Distinct from Last difficulty · / end Difficulty · (double-spaced) /
 * setup line / Objective · / Map · / species motto.
 */
export function lobbyDifficultyTipLine(): string {
  const d = difficultyCopy(loadMatchPrefs().difficulty);
  return t('lobby.difficultyTip', { label: d.label, blurb: d.blurb });
}

/** Species · map · difficulty — same shape as pause.setup for rematch context. */
export function lobbySetupLine(): string {
  const prefs = loadMatchPrefs();
  return t('pause.setup', {
    species: speciesName(prefs.species),
    map: mapCopy(prefs.mapId).label,
    difficulty: difficultyCopy(prefs.difficulty).label,
  });
}

/**
 * Estimated match length from recent local summaries (rounded minutes).
 * Falls back to a quiet default when no history yet.
 */
export function lobbyMatchLengthTipLine(limit = 8): string {
  const recent = loadMatchSummaries().summaries.slice(0, limit);
  if (recent.length === 0) return t('lobby.matchLengthDefault');
  const avgMs =
    recent.reduce((sum, s) => sum + Math.max(0, s.durationMs), 0) /
    recent.length;
  const mins = Math.max(1, Math.round(avgMs / 60_000));
  return t('lobby.matchLengthAvg', { n: mins });
}
