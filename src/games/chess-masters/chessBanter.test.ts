/** Chess Masters — when the talking bot speaks up on its own. */
import { describe, expect, it } from 'vitest';
import {
  BANTER_COOLDOWN_TURNS,
  NO_BANTER_YET,
  QUIET_GAP_TURNS,
  endMoment,
  startMoment,
  turnMoment,
  type TurnFacts,
} from './chessBanter';
import { BISHOP, BLACK, KING, KNIGHT, PAWN, QUEEN, ROOK, WHITE, type PieceType } from './chessCore';
import type { BoardFacts, BoardNote } from './chessInsight';
import type { TurnReport } from './chessMatch';

const report = (over: Partial<TurnReport> = {}): TurnReport => ({
  captured: null,
  blasted: null,
  born: null,
  collected: null,
  spawned: null,
  turnEnded: true,
  doubleCutShort: false,
  check: false,
  ...over,
});

const board = (over: Partial<BoardFacts> = {}): BoardFacts => ({ phase: 'middlegame', balance: 0, turns: 10, notes: [], ...over });

const facts = (over: Partial<TurnFacts> = {}): TurnFacts => ({
  report: report(),
  mover: WHITE,
  human: WHITE,
  turns: 10,
  lastBanterTurn: NO_BANTER_YET,
  board: board(),
  told: new Set<BoardNote>(),
  ...over,
});

describe('turnMoment', () => {
  it('stays quiet on an ordinary move soon after the bot last spoke', () => {
    expect(turnMoment(facts({ lastBanterTurn: 6 }))).toBeNull();
  });

  it('remarks when the player takes a queen or a rook', () => {
    expect(turnMoment(facts({ report: report({ captured: QUEEN }) }))).toEqual({ event: 'player-took', piece: 'queen', board: board() });
    expect(turnMoment(facts({ report: report({ captured: ROOK }) }))).toEqual({ event: 'player-took', piece: 'rook', board: board() });
  });

  it('remarks when the bot takes a queen or a rook', () => {
    expect(turnMoment(facts({ mover: BLACK, report: report({ captured: QUEEN }) }))).toEqual({
      event: 'bot-took',
      piece: 'queen',
      board: board(),
    });
  });

  it('ignores small captures, which would make the bot chatter', () => {
    for (const captured of [PAWN, KNIGHT, BISHOP, KING] as PieceType[]) {
      expect(turnMoment(facts({ lastBanterTurn: 6, report: report({ captured }) })), String(captured)).toBeNull();
    }
  });

  it('remarks on a check, by whoever gave it', () => {
    expect(turnMoment(facts({ report: report({ check: true }) }))).toEqual({ event: 'player-check', board: board() });
    expect(turnMoment(facts({ mover: BLACK, report: report({ check: true }) }))).toEqual({ event: 'bot-check', board: board() });
  });

  it('prefers the capture when a move both takes a queen and gives check', () => {
    expect(turnMoment(facts({ report: report({ captured: QUEEN, check: true }) }))).toEqual({
      event: 'player-took',
      piece: 'queen',
      board: board(),
    });
  });

  it('works when the player has the black pieces', () => {
    expect(turnMoment(facts({ human: BLACK, mover: BLACK, report: report({ captured: ROOK }) }))).toMatchObject({
      event: 'player-took',
      piece: 'rook',
    });
    expect(turnMoment(facts({ human: BLACK, mover: WHITE, report: report({ captured: ROOK }) }))).toMatchObject({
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
    expect(turnMoment(facts({ turns: 0, report: report({ check: true }) }))).toMatchObject({ event: 'player-check' });
  });
});

describe('turnMoment: quiet moves', () => {
  it('jokes about something odd on the board, sending only the notes that are new', () => {
    const moment = turnMoment(facts({ board: board({ notes: ['player-knight-on-rim', 'player-queen-early'] }) }));
    expect(moment).toEqual({
      event: 'player-moved',
      board: board({ notes: ['player-knight-on-rim', 'player-queen-early'] }),
    });
    const told = new Set<BoardNote>(['player-queen-early']);
    expect(turnMoment(facts({ told, board: board({ notes: ['player-knight-on-rim', 'player-queen-early'] }) }))).toEqual({
      event: 'player-moved',
      board: board({ notes: ['player-knight-on-rim'] }),
    });
  });

  it('never tells the same joke twice, and stays quiet on a calm stretch', () => {
    const told = new Set<BoardNote>(['player-knight-on-rim']);
    const calm = facts({ told, board: board({ notes: ['player-knight-on-rim'] }), lastBanterTurn: 10 - BANTER_COOLDOWN_TURNS });
    expect(turnMoment(calm)).toBeNull();
  });

  it('comments on the move anyway after a long quiet stretch, with no notes', () => {
    const quiet = facts({ lastBanterTurn: 10 - QUIET_GAP_TURNS });
    expect(turnMoment(quiet)).toEqual({ event: 'player-moved', board: board({ notes: [] }) });
    expect(turnMoment(facts({ lastBanterTurn: 10 - QUIET_GAP_TURNS + 1 }))).toBeNull();
  });

  it('only comments on quiet moves the player made, not on the bot own moves', () => {
    const noisy = board({ notes: ['player-knight-on-rim'] });
    expect(turnMoment(facts({ mover: BLACK, board: noisy }))).toBeNull();
  });

  it('respects the cooldown even when something odd is on the board', () => {
    const noisy = board({ notes: ['player-piece-loose'] });
    expect(turnMoment(facts({ board: noisy, lastBanterTurn: 10 - BANTER_COOLDOWN_TURNS + 1 }))).toBeNull();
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
