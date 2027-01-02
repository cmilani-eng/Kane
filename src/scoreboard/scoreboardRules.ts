/**
 * Site scoreboard — the rules, with no browser, network or Phaser code: which games can have a
 * top score, what a stored total may look like, and when a browser may add to the totals.
 * database.rules.json enforces the same limits on the server, and the tests hold the two
 * together. docs/scoreboard.md explains the choices.
 *
 * What the words mean:
 *  - a visitor is one browser that has opened the games site, counted once;
 *  - a play is one round, match or quest that was started;
 *  - a top score exists only where the game itself has a score (see SCORES);
 *  - a win/loss record is kept per Blob Evolution map (Easy / Medium / Hard) and Speed Chase.
 *
 * Only totals are kept: no names, no free text, no identifiers.
 *
 * Called by: ./scoreboard.ts, ../presentation/ui/scoreboardPanel.ts
 * Tested by: ./scoreboardRules.test.ts, rules-tests/scoreboard.rules.test.ts
 */
import { MAP_IDS } from '../games/blob-evolution/blobRules';
import { LEVEL_IDS, type LevelId } from '../games/skate-rush/skateLevels';
import type { MessageKey } from '../i18n/messages';

export interface ScoreBoard {
  readonly id: string;
  readonly label: MessageKey;
}

export type GameScore =
  | { readonly kind: 'none'; readonly why: MessageKey }
  | { readonly kind: 'best'; readonly boards: readonly ScoreBoard[] }
  /** Site-wide wins and losses, one board per difficulty / mode. */
  | { readonly kind: 'record'; readonly boards: readonly ScoreBoard[] };

export type RecordOutcome = 'wins' | 'losses';
export const RECORD_OUTCOMES: readonly RecordOutcome[] = ['wins', 'losses'];

/** Blob map ids plus Speed Chase — Easy / Medium / Hard match Small / Medium / Large. */
export const BLOB_RECORD_IDS = [...MAP_IDS, 'chase'] as const;
export type BlobRecordId = (typeof BLOB_RECORD_IDS)[number];

const SKATE_LABELS: Record<LevelId, MessageKey> = {
  easy: 'skate.level.easy',
  medium: 'skate.level.medium',
  hard: 'skate.level.hard',
  extreme: 'skate.level.extreme',
};

const BLOB_RECORD_LABELS: Record<BlobRecordId, MessageKey> = {
  dark: 'board.blob.easy',
  playground: 'board.blob.medium',
  castle: 'board.blob.hard',
  chase: 'board.blob.chase',
};

/**
 * What "top score" / result means for each game. Every game in the registry must be listed, so a
 * new game has to decide. A game without a score of its own shows the reason instead of a number.
 */
export const SCORES = {
  // A battle is won or lost — no numeric score yet.
  kane: { kind: 'none', why: 'board.why.kane' },
  // Classic maps (Easy / Medium / Hard) and Speed Chase each keep their own W/L.
  'blob-evolution': {
    kind: 'record',
    boards: BLOB_RECORD_IDS.map((id) => ({ id, label: BLOB_RECORD_LABELS[id] })),
  },
  // The run score the game shows. The levels are not comparable, so each has its own.
  'skate-rush': {
    kind: 'best',
    boards: LEVEL_IDS.map((id) => ({ id, label: SKATE_LABELS[id] })),
  },
  // For 10 and 11 year olds: no public marks to compare. Stars also stop at 3.
  'sats-quest': { kind: 'none', why: 'board.why.sats' },
  // Upgrade points are money for the Workshop, not a score.
  'chess-masters': { kind: 'none', why: 'board.why.chess' },
  // Free play: stars only grow with time spent.
  'ragdoll-physics': { kind: 'none', why: 'board.why.ragdoll' },
  // Furthest wave and best score stay on the device; a site-wide top score would need a rules change.
  'zombie-run': { kind: 'none', why: 'board.why.zombie' },
  // Best score per getaway stays on the device; a site-wide top score would need a rules change.
  'on-the-run': { kind: 'none', why: 'board.why.run' },
  // Creative studio: posting is local, not a score.
  'movie-animator': { kind: 'none', why: 'board.why.movie' },
  // A story is escaped or not.
  'horror-hub': { kind: 'none', why: 'board.why.horror' },
  // Points only buy fighters and grow with every fight: time spent, not skill.
  'fighter-heroes': { kind: 'none', why: 'board.why.fighter' },
  // A match is won or lost between friends, or against practice bots.
  'squad-showdown': { kind: 'none', why: 'board.why.showdown' },
  // You get out or you get caught; the index of tactics stays on the device.
  'prison-escape': { kind: 'none', why: 'board.why.prison' },
} as const satisfies Record<string, GameScore>;

export type ScoreGameId = keyof typeof SCORES;
export const SCORE_GAME_IDS = Object.keys(SCORES) as readonly ScoreGameId[];
export const RECORD_GAME_IDS = SCORE_GAME_IDS.filter((id) => SCORES[id].kind === 'record');

/**
 * The highest score that is accepted. A Skate Rush score grows by about 7 a second, so this is
 * close to four hours without a crash: far above real play, low enough to keep silly numbers out.
 */
export const MAX_SCORE = 100_000;

export function hasBoard(game: ScoreGameId, board: string): boolean {
  const score: GameScore = SCORES[game];
  return score.kind === 'best' && score.boards.some((entry) => entry.id === board);
}

export function hasRecordBoard(game: ScoreGameId, board: string): boolean {
  const score: GameScore = SCORES[game];
  return score.kind === 'record' && score.boards.some((entry) => entry.id === board);
}

export function isRecordOutcome(value: string): value is RecordOutcome {
  return (RECORD_OUTCOMES as readonly string[]).includes(value);
}

/** A finished run's score as it may be stored: a whole number from 1 to MAX_SCORE, or null. */
export function cleanScore(score: number): number | null {
  const whole = Math.floor(score);
  return Number.isSafeInteger(whole) && whole >= 1 && whole <= MAX_SCORE ? whole : null;
}

// ---------------------------------------------------------------- where the totals live

export const VISITORS_PATH = 'visitors';
export const playsPath = (game: ScoreGameId): string => `plays/${game}`;
export const bestPath = (game: ScoreGameId, board: string): string => `best/${game}/${board}`;
export const recordPath = (game: ScoreGameId, board: string, outcome: RecordOutcome): string =>
  `record/${game}/${board}/${outcome}`;

// ---------------------------------------------------------------- reading them

export interface GameRecord {
  readonly wins: number;
  readonly losses: number;
}

export interface ScoreboardTotals {
  readonly visitors: number;
  readonly plays: Readonly<Record<ScoreGameId, number>>;
  /** Top scores by game, then board. A board nobody has a score on is left out. */
  readonly best: Readonly<Partial<Record<ScoreGameId, Readonly<Record<string, number>>>>>;
  /** Win/loss totals by game, then board (Blob maps / chase). */
  readonly record: Readonly<Partial<Record<ScoreGameId, Readonly<Record<string, GameRecord>>>>>;
}

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

const total = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

const storedScore = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? cleanScore(value) : null;

/**
 * The database's answer as totals. Only known games, known boards and whole numbers in range
 * survive, so nothing else in the database (text, say) can ever reach the page.
 */
export function readTotals(raw: unknown): ScoreboardTotals {
  const root = asObject(raw);
  const plays = asObject(root.plays);
  const best: Partial<Record<ScoreGameId, Record<string, number>>> = {};
  const records: Partial<Record<ScoreGameId, Record<string, GameRecord>>> = {};
  for (const game of SCORE_GAME_IDS) {
    const score: GameScore = SCORES[game];
    if (score.kind === 'best') {
      const stored = asObject(asObject(root.best)[game]);
      const found: Record<string, number> = {};
      for (const { id } of score.boards) {
        const value = storedScore(stored[id]);
        if (value !== null) found[id] = value;
      }
      if (Object.keys(found).length > 0) best[game] = found;
    } else if (score.kind === 'record') {
      const stored = asObject(asObject(root.record)[game]);
      const found: Record<string, GameRecord> = {};
      for (const { id } of score.boards) {
        const board = asObject(stored[id]);
        found[id] = { wins: total(board.wins), losses: total(board.losses) };
      }
      records[game] = found;
    }
  }
  return {
    visitors: total(root.visitors),
    plays: Object.fromEntries(SCORE_GAME_IDS.map((game) => [game, total(plays[game])])) as Record<
      ScoreGameId,
      number
    >,
    best,
    record: records,
  };
}

// ---------------------------------------------------------------- showing them

export interface ScoreRow {
  readonly game: ScoreGameId;
  readonly title: MessageKey;
  readonly plays: number;
  /** One line per board for a game with a numeric top score; null otherwise. */
  readonly boards: readonly { readonly label: MessageKey; readonly best: number | null }[] | null;
  /** One line per difficulty / mode for a W/L record; null otherwise. */
  readonly records: readonly { readonly label: MessageKey; readonly wins: number; readonly losses: number }[] | null;
  /** Why there is no score; null for a game with a score or a record. */
  readonly why: MessageKey | null;
}

const isScoreGame = (id: string): id is ScoreGameId => Object.hasOwn(SCORES, id);

/** One row per game, in the order given (the registry's, as the picker shows them). */
export function scoreRows(
  games: readonly { readonly id: string; readonly title: MessageKey }[],
  totals: ScoreboardTotals,
): ScoreRow[] {
  return games.flatMap(({ id, title }) => {
    if (!isScoreGame(id)) return [];
    const score: GameScore = SCORES[id];
    return [
      {
        game: id,
        title,
        plays: totals.plays[id],
        boards:
          score.kind === 'best'
            ? score.boards.map((board) => ({
                label: board.label,
                best: totals.best[id]?.[board.id] ?? null,
              }))
            : null,
        records:
          score.kind === 'record'
            ? score.boards.map((board) => ({
                label: board.label,
                wins: totals.record[id]?.[board.id]?.wins ?? 0,
                losses: totals.record[id]?.[board.id]?.losses ?? 0,
              }))
            : null,
        why: score.kind === 'none' ? score.why : null,
      },
    ];
  });
}

// ---------------------------------------------------------------- who may add to them

/** The only pages whose visitors, plays and scores count towards the live totals. */
export const LIVE_HOSTS: readonly string[] = ['kane.games', 'kane-rts-game.web.app', 'kane-rts-game.firebaseapp.com'];

/** Search robots and page testers run the page's scripts too; they are not visitors. */
const ROBOT = /googlebot|bingbot|[a-z]+bot\/|\bbot\b|crawler|spider|headlesschrome|lighthouse|bingpreview/i;

/** True for a database on this machine, which is to say an emulator holding test data. */
export function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  } catch {
    return false;
  }
}

export interface ReportEnvironment {
  readonly databaseUrl: string;
  /** The page's host name, without a port. */
  readonly pageHost: string;
  readonly userAgent: string;
  /** True when a script drives the browser (`navigator.webdriver`). */
  readonly automated: boolean;
}

/**
 * Whether this browser may add to the totals. Against an emulator, always. Against a live
 * database only from the live site, so development and preview builds never add test numbers,
 * and never for robots. This keeps honest numbers clean; it is not a defence against someone
 * who sends requests by hand.
 */
export function mayReport({ databaseUrl, pageHost, userAgent, automated }: ReportEnvironment): boolean {
  if (!databaseUrl) return false;
  if (isLoopbackUrl(databaseUrl)) return true;
  return LIVE_HOSTS.includes(pageHost) && !automated && !ROBOT.test(userAgent);
}
