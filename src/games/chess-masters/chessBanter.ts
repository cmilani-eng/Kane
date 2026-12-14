/**
 * Chess Masters — when the talking bot speaks up on its own. The game works out the moment (a
 * big capture, a check, a quiet move, the start or end of a game) and the facts about the board
 * (chessInsight.ts) from the rules, in code; the bot's persona on the server only finds the
 * words and the joke. So the bot jokes about what is really on the board and cannot comment on
 * something that did not happen.
 *
 * Called by: ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessBanter.test.ts
 */
import { BISHOP, KNIGHT, PAWN, QUEEN, ROOK, type Color, type PieceType } from './chessCore';
import type { BoardFacts, BoardNote } from './chessInsight';
import type { Outcome, TurnReport } from './chessMatch';

export type BanterPiece = 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export type BanterEvent =
  | 'game-start'
  | 'bot-took'
  | 'player-took'
  | 'bot-check'
  | 'player-check'
  /** A quiet move by the player: the bot jokes about the move, the material or something odd on the board. */
  | 'player-moved'
  | 'player-won'
  | 'bot-won'
  | 'draw';

export interface BanterMoment {
  event: BanterEvent;
  /** For `bot-took` and `player-took`. */
  piece?: BanterPiece;
  /** What is really on the board, so the joke is about this game. */
  board?: BoardFacts;
}

/** At most one unprompted remark every this many turns, so the bot does not chatter. */
export const BANTER_COOLDOWN_TURNS = 3;

/** After this many quiet turns the bot comments on the player's move anyway. */
export const QUIET_GAP_TURNS = 6;

/** `lastBanterTurn` before the bot has said anything in a game. */
export const NO_BANTER_YET = -BANTER_COOLDOWN_TURNS;

const PIECE_WORDS: Readonly<Partial<Record<PieceType, BanterPiece>>> = {
  [QUEEN]: 'queen',
  [ROOK]: 'rook',
  [BISHOP]: 'bishop',
  [KNIGHT]: 'knight',
  [PAWN]: 'pawn',
};

/** Only the heavy pieces are worth a remark. */
const WORTH_A_REMARK: readonly PieceType[] = [QUEEN, ROOK];

export interface TurnFacts {
  report: TurnReport;
  /** Who just moved. */
  mover: Color;
  /** The player's colour. */
  human: Color;
  /** Completed turns after this one. */
  turns: number;
  lastBanterTurn: number;
  /** The board after this move. */
  board: BoardFacts;
  /** Odd things on the board the bot has already joked about, so it does not repeat a joke. */
  told: ReadonlySet<BoardNote>;
}

/** A remark for the move just played, or null (a quiet move, or the bot spoke too recently). */
export function turnMoment({ report, mover, human, turns, lastBanterTurn, board, told }: TurnFacts): BanterMoment | null {
  const gap = turns - lastBanterTurn;
  if (gap < BANTER_COOLDOWN_TURNS) return null;
  const byPlayer = mover === human;
  const taken = report.captured;
  if (taken !== null && WORTH_A_REMARK.includes(taken)) {
    const piece = PIECE_WORDS[taken];
    if (piece) return { event: byPlayer ? 'player-took' : 'bot-took', piece, board };
  }
  if (report.check) return { event: byPlayer ? 'player-check' : 'bot-check', board };
  if (!byPlayer) return null;
  // A quiet move: only worth a remark if something new is odd on the board, or it has been a while.
  const fresh = board.notes.filter((note) => !told.has(note));
  if (fresh.length > 0 || gap >= QUIET_GAP_TURNS) return { event: 'player-moved', board: { ...board, notes: fresh } };
  return null;
}

/** The remark for the end of a game against the computer. */
export function endMoment(outcome: Outcome, human: Color): BanterMoment {
  if (outcome.winner === null) return { event: 'draw' };
  return { event: outcome.winner === human ? 'player-won' : 'bot-won' };
}

export const startMoment = (): BanterMoment => ({ event: 'game-start' });
