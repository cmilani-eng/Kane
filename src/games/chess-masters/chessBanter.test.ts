/** Chess Masters — when the talking bot speaks up on its own. */
import { describe, expect, it } from 'vitest';
import {
  BANTER_COOLDOWN_TURNS,
  NO_BANTER_YET,
  endMoment,
  startMoment,
  turnMoment,
  type TurnFacts,
} from './chessBanter';
import { BISHOP, BLACK, KING, KNIGHT, PAWN, QUEEN, ROOK, WHITE, type PieceType } from './chessCore';
import type { TurnReport } from './chessMatch';

const report = (over: Partial<TurnReport> = {}): TurnReport => ({
  captured: null,
  collected: null,
  spawned: null,
  turnEnded: true,
  doubleCutShort: false,
  check: false,
  ...over,
});

const facts = (over: Partial<TurnFacts> = {}): TurnFacts => ({
  report: report(),
  mover: WHITE,
  human: WHITE,
  turns: 10,
  lastBanterTurn: NO_BANTER_YET,
  ...over,
});

describe('turnMoment', () => {
  it('stays quiet on an ordinary move', () => {
    expect(turnMoment(facts())).toBeNull();
  });

  it('remarks when the player takes a queen or a rook', () => {
    expect(turnMoment(facts({ report: report({ captured: QUEEN }) }))).toEqual({ event: 'player-took', piece: 'queen' });
    expect(turnMoment(facts({ report: report({ captured: ROOK }) }))).toEqual({ event: 'player-took', piece: 'rook' });
  });

  it('remarks when the bot takes a queen or a rook', () => {
    expect(turnMoment(facts({ mover: BLACK, report: report({ captured: QUEEN }) }))).toEqual({
      event: 'bot-took',
      piece: 'queen',
    });
  });

  it('ignores small captures, which would make the bot chatter', () => {
    for (const captured of [PAWN, KNIGHT, BISHOP, KING] as PieceType[]) {
      expect(turnMoment(facts({ report: report({ captured }) })), String(captured)).toBeNull();
    }
  });

  it('remarks on a check, by whoever gave it', () => {
    expect(turnMoment(facts({ report: report({ check: true }) }))).toEqual({ event: 'player-check' });
    expect(turnMoment(facts({ mover: BLACK, report: report({ check: true }) }))).toEqual({ event: 'bot-check' });
  });

  it('prefers the capture when a move both takes a queen and gives check', () => {
    expect(turnMoment(facts({ report: report({ captured: QUEEN, check: true }) }))).toEqual({
      event: 'player-took',
      piece: 'queen',
    });
  });

  it('works when the player has the black pieces', () => {
    expect(turnMoment(facts({ human: BLACK, mover: BLACK, report: report({ captured: ROOK }) }))).toEqual({
      event: 'player-took',
      piece: 'rook',
    });
    expect(turnMoment(facts({ human: BLACK, mover: WHITE, report: report({ captured: ROOK }) }))).toEqual({
      event: 'bot-took',
      piece: 'rook',
    });
  });

  it('waits out the cooldown after the bot has spoken', () => {
    const big = report({ captured: QUEEN });
    expect(turnMoment(facts({ report: big, turns: 10, lastBanterTurn: 10 - BANTER_COOLDOWN_TURNS + 1 }))).toBeNull();
    expect(turnMoment(facts({ report: big, turns: 10, lastBanterTurn: 10 - BANTER_COOLDOWN_TURNS }))).not.toBeNull();
  });

  it('is free to speak on the very first turn of a game', () => {
    expect(turnMoment(facts({ turns: 0, report: report({ check: true }) }))).toEqual({ event: 'player-check' });
  });
});

describe('endMoment and startMoment', () => {
  it('says who won, from the player point of view', () => {
    expect(endMoment({ winner: WHITE, reason: 'checkmate' }, WHITE)).toEqual({ event: 'player-won' });
    expect(endMoment({ winner: BLACK, reason: 'checkmate' }, WHITE)).toEqual({ event: 'bot-won' });
    expect(endMoment({ winner: BLACK, reason: 'resign' }, BLACK)).toEqual({ event: 'player-won' });
  });

  it('calls a draw a draw', () => {
    expect(endMoment({ winner: null, reason: 'stalemate' }, WHITE)).toEqual({ event: 'draw' });
  });

  it('greets at the start', () => {
    expect(startMoment()).toEqual({ event: 'game-start' });
  });
});
