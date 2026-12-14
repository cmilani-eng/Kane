/**
 * Chess Masters — when the talking bot speaks up on its own. The game works out the moment (a
 * big capture, a check, the start or end of a game) from the rules, in code; the bot's persona
 * on the server only finds the words for it. So the bot never has to judge a position, and it
 * cannot comment on something that did not happen.
 *
 * Called by: ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessBanter.test.ts
 */
import { BISHOP, KNIGHT, PAWN, QUEEN, ROOK, type Color, type PieceType } from './chessCore';
import type { Outcome, TurnReport } from './chessMatch';

export type BanterPiece = 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export type BanterEvent =
  | 'game-start'
  | 'bot-took'
  | 'player-took'
  | 'bot-check'
  | 'player-check'
  | 'player-won'
  | 'bot-won'
  | 'draw';

export interface BanterMoment {
  event: BanterEvent;
  /** For `bot-took` and `player-took`. */
  piece?: BanterPiece;
}

/** At most one unprompted remark every this many turns, so the bot does not chatter. */
export const BANTER_COOLDOWN_TURNS = 4;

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
}

/** A remark for the move just played, or null (a quiet move, or the bot spoke too recently). */
export function turnMoment({ report, mover, human, turns, lastBanterTurn }: TurnFacts): BanterMoment | null {
  if (turns - lastBanterTurn < BANTER_COOLDOWN_TURNS) return null;
  const byPlayer = mover === human;
  const taken = report.captured;
  if (taken !== null && WORTH_A_REMARK.includes(taken)) {
    const piece = PIECE_WORDS[taken];
    if (piece) return { event: byPlayer ? 'player-took' : 'bot-took', piece };
  }
  if (report.check) return { event: byPlayer ? 'player-check' : 'bot-check' };
  return null;
}

/** The remark for the end of a game against the computer. */
export function endMoment(outcome: Outcome, human: Color): BanterMoment {
  if (outcome.winner === null) return { event: 'draw' };
  return { event: outcome.winner === human ? 'player-won' : 'bot-won' };
}

export const startMoment = (): BanterMoment => ({ event: 'game-start' });
