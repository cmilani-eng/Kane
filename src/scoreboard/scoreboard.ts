/**
 * Site scoreboard — the one place the site and every game report to.
 *
 * A game calls `reportPlay` when a round starts and, if it has a score, `reportScore` when
 * the run ends. src/main.ts calls `reportVisit` once as the page opens. Nothing here ever
 * throws or makes a game wait: a scoreboard problem must not interrupt play.
 *
 * What is kept in the browser: one note, `kane.scoreboard.visit.v1`, saying that this browser
 * has been counted. It holds no id and is never sent anywhere.
 *
 * Called by: src/main.ts, each game's scene or controller, ../presentation/ui/scoreboardPanel.ts
 * Tested by: ./scoreboard.test.ts
 */
import { loadFirebasePublicConfig } from '../firebase/publicConfig';
import { deviceStorage } from '../storage/deviceJsonStore';
import { createScoreboardRemote, type ScoreboardRemote } from './scoreboardRemote';
import {
  bestPath,
  cleanScore,
  hasBoard,
  hasRecordBoard,
  isLoopbackUrl,
  isRecordOutcome,
  mayReport,
  playsPath,
  readTotals,
  recordPath,
  VISITORS_PATH,
  type RecordOutcome,
  type ScoreboardTotals,
  type ScoreGameId,
} from './scoreboardRules';

export const VISIT_KEY = 'kane.scoreboard.visit.v1';

export type ScoreboardState =
  | { readonly kind: 'ready'; readonly totals: ScoreboardTotals; readonly testData: boolean }
  /** There is no database, or its rules do not allow the scoreboard yet. */
  | { readonly kind: 'off' }
  | { readonly kind: 'error' };

export interface ScoreboardDeps {
  /** Null when no database is configured. */
  readonly remote: ScoreboardRemote | null;
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** Whether this browser may add to the totals (see `mayReport`). */
  readonly mayReport: boolean;
  /** True when the totals come from a local emulator, so the page can say so. */
  readonly testData: boolean;
}

export interface Scoreboard {
  reportVisit(): Promise<void>;
  reportPlay(game: ScoreGameId): Promise<void>;
  reportScore(game: ScoreGameId, board: string, score: number): Promise<void>;
  /** Count one win or loss for a Blob map / Speed Chase board. */
  reportResult(game: ScoreGameId, board: string, outcome: RecordOutcome): Promise<void>;
  load(): Promise<ScoreboardState>;
}

async function quietly(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    // A total that could not be counted is not worth an error in the middle of a game.
  }
}

export function createScoreboard({ remote, storage, mayReport: reports, testData }: ScoreboardDeps): Scoreboard {
  const writer = reports ? remote : null;
  let visit: Promise<void> | null = null;

  async function countVisit(): Promise<void> {
    if (!writer || !storage || storage.getItem(VISIT_KEY) === 'counted') return;
    // Throws, or does nothing, in a browser that will not remember: then it is not counted,
    // because it would be counted again on every reload.
    storage.setItem(VISIT_KEY, 'sending');
    if (storage.getItem(VISIT_KEY) !== 'sending') return;
    let counted = false;
    try {
      counted = (await writer.addOne(VISITORS_PATH)).ok;
    } finally {
      if (counted) storage.setItem(VISIT_KEY, 'counted');
      else storage.removeItem(VISIT_KEY);
    }
  }

  return {
    reportVisit() {
      visit ??= quietly(countVisit).finally(() => {
        visit = null;
      });
      return visit;
    },

    reportPlay: (game) =>
      quietly(async () => {
        await writer?.addOne(playsPath(game));
      }),

    reportScore: (game, board, score) =>
      quietly(async () => {
        const value = cleanScore(score);
        if (!writer || value === null || !hasBoard(game, board)) return;
        const path = bestPath(game, board);
        // Skip the write only when we already know a better score is stored. If the read fails,
        // still try the write — the rules refuse a lower score, and a failed read must not
        // block the first Medium/Hard/Extreme top.
        const top = await writer.read(path);
        if (top.ok && typeof top.value === 'number' && top.value >= value) return;
        await writer.set(path, value);
      }),

    reportResult: (game, board, outcome) =>
      quietly(async () => {
        if (!writer || !hasRecordBoard(game, board) || !isRecordOutcome(outcome)) return;
        await writer.addOne(recordPath(game, board, outcome));
      }),

    async load() {
      if (!remote) return { kind: 'off' };
      try {
        const answer = await remote.read();
        if (answer.ok) return { kind: 'ready', totals: readTotals(answer.value), testData };
        return { kind: answer.reason === 'refused' ? 'off' : 'error' };
      } catch {
        return { kind: 'error' };
      }
    },
  };
}

// ---------------------------------------------------------------- this page's scoreboard

function forThisPage(): Scoreboard {
  const databaseUrl = loadFirebasePublicConfig().databaseURL;
  const browser = typeof navigator === 'undefined' ? null : navigator;
  return createScoreboard({
    remote: databaseUrl ? createScoreboardRemote(databaseUrl) : null,
    storage: deviceStorage(),
    mayReport: mayReport({
      databaseUrl,
      pageHost: typeof location === 'undefined' ? '' : location.hostname,
      userAgent: browser?.userAgent ?? '',
      automated: browser?.webdriver === true,
    }),
    testData: isLoopbackUrl(databaseUrl),
  });
}

let shared: Scoreboard | null = null;
const page = (): Scoreboard => (shared ??= forThisPage());

export const reportVisit = (): void => void quietly(() => page().reportVisit());
export const reportPlay = (game: ScoreGameId): void => void quietly(() => page().reportPlay(game));
export const reportScore = (game: ScoreGameId, board: string, score: number): void =>
  void quietly(() => page().reportScore(game, board, score));
export const reportResult = (game: ScoreGameId, board: string, outcome: RecordOutcome): void =>
  void quietly(() => page().reportResult(game, board, outcome));
export const loadScoreboard = async (): Promise<ScoreboardState> => {
  try {
    return await page().load();
  } catch {
    return { kind: 'error' };
  }
};
