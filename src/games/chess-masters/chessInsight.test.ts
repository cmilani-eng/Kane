/** Chess Masters — what the talking bot may know about the board, worked out from real positions. */
import { describe, expect, it } from 'vitest';
import { BLACK, QUEEN, WHITE, parseFen, parseSquare, type Action, type Color } from './chessCore';
import { BOARD_NOTES, MAX_NOTES, boardFacts, type BoardFacts } from './chessInsight';
import { createMatch, playAction, type Match } from './chessMatch';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const matchOf = (fen: string, turns = 0): Match => ({ ...createMatch({ mode: 'classic', position: parseFen(fen) }), turns });
const factsOf = (fen: string, turns = 0, human: Color = WHITE): BoardFacts => boardFacts(matchOf(fen, turns), human);

const move = (from: string, to: string, extra: Partial<Action> = {}): Action =>
  ({ type: 'move', from: parseSquare(from), to: parseSquare(to), ...extra }) as Action;

function play(match: Match, ...actions: Action[]): Match {
  return actions.reduce((current, action) => {
    const result = playAction(current, action);
    if (!result) throw new Error(`illegal action ${JSON.stringify(action)}`);
    return result.match;
  }, match);
}

describe('boardFacts: material and phase', () => {
  it('sees an even opening at the start', () => {
    expect(factsOf(START)).toEqual({ phase: 'opening', balance: 0, turns: 0, notes: [] });
  });

  it('counts material in whole pawns from the player side', () => {
    expect(factsOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1').balance).toBe(-9);
    expect(factsOf('rnbqkbn1/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').balance).toBe(5);
    expect(factsOf('rnbqkbn1/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 0, BLACK).balance).toBe(-5);
  });

  it('moves from the opening to the middlegame and the endgame', () => {
    expect(factsOf(START, 14).phase).toBe('opening');
    expect(factsOf(START, 15).phase).toBe('middlegame');
    expect(factsOf('4k3/8/8/8/8/8/4P3/K3R3 w - - 0 1', 30).phase).toBe('endgame');
  });
});

describe('boardFacts: the last move', () => {
  it('describes a plain move by the player and the reply by the bot', () => {
    const afterOne = play(matchOf(START), move('e2', 'e4', { flag: 'push2' }));
    expect(boardFacts(afterOne, WHITE).last).toEqual({ by: 'player', piece: 'pawn', to: 'e4' });
    const afterTwo = play(afterOne, move('e7', 'e5', { flag: 'push2' }));
    expect(boardFacts(afterTwo, WHITE).last).toEqual({ by: 'bot', piece: 'pawn', to: 'e5' });
    expect(boardFacts(afterTwo, WHITE).turns).toBe(2);
  });

  it('flips who is the player when the player has black', () => {
    const afterOne = play(matchOf(START), move('e2', 'e4', { flag: 'push2' }));
    expect(boardFacts(afterOne, BLACK).last?.by).toBe('bot');
  });

  it('notes a capture, a castle and a promotion with check', () => {
    const taken = play(matchOf('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'), move('e4', 'd5'));
    expect(boardFacts(taken, WHITE).last).toEqual({ by: 'player', piece: 'pawn', to: 'd5', captured: 'pawn' });
    const castled = play(matchOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), move('e1', 'g1', { flag: 'castle' }));
    expect(boardFacts(castled, WHITE).last).toMatchObject({ piece: 'king', to: 'g1', castled: true });
    const promoted = play(matchOf('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'), move('a7', 'a8', { promo: QUEEN }));
    expect(boardFacts(promoted, WHITE).last).toMatchObject({ piece: 'pawn', to: 'a8', promoted: true, check: true });
  });

  it('has no last move before anything is played', () => {
    expect(factsOf(START)).not.toHaveProperty('last');
  });
});

describe('boardFacts: things worth a joke', () => {
  it('spots a player piece that can be taken for free, and not one that is protected', () => {
    expect(factsOf('4k3/8/8/8/4B3/2n5/8/4K3 w - - 0 1').notes).toContain('player-piece-loose');
    expect(factsOf('4k3/8/8/8/4B3/2nP4/8/4K3 w - - 0 1').notes).not.toContain('player-piece-loose');
  });

  it('spots a bot piece left loose', () => {
    expect(factsOf('4k3/8/8/4n3/8/2B5/8/4K3 w - - 0 1').notes).toContain('bot-piece-loose');
  });

  it('spots a knight on the edge of the board', () => {
    expect(factsOf('4k3/8/8/8/8/8/8/N3K3 w - - 0 1').notes).toEqual(['player-knight-on-rim']);
    expect(factsOf('4k3/8/8/8/8/5N2/8/4K3 w - - 0 1').notes).toEqual([]);
  });

  it('spots a queen that came out early, but only early on', () => {
    const fen = 'rnbqkbnr/pppppppp/8/7Q/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1';
    expect(factsOf(fen, 4).notes).toContain('player-queen-early');
    expect(factsOf(fen, 12).notes).not.toContain('player-queen-early');
    expect(factsOf(START, 4).notes).not.toContain('player-queen-early');
  });

  it('spots a king that has not moved and pieces still asleep, once the game is under way', () => {
    expect(factsOf(START, 8).notes).toEqual([]);
    expect(factsOf(START, 16).notes).toEqual(['player-king-stuck', 'player-pieces-asleep']);
  });

  it('spots a pawn racing for the far end', () => {
    expect(factsOf('4k3/8/P7/8/8/8/8/4K3 w - - 0 1').notes).toContain('player-pawn-racing');
    expect(factsOf('4k3/8/8/8/P7/8/8/4K3 w - - 0 1').notes).not.toContain('player-pawn-racing');
  });

  it('spots a one-for-one trade', () => {
    const traded = play(matchOf('4k3/8/2p5/3p4/4P3/8/8/4K3 w - - 0 1'), move('e4', 'd5'), move('c6', 'd5'));
    expect(boardFacts(traded, WHITE).notes).toContain('trade');
    const single = play(matchOf('4k3/8/2p5/3p4/4P3/8/8/4K3 w - - 0 1'), move('e4', 'd5'));
    expect(boardFacts(single, WHITE).notes).not.toContain('trade');
  });

  it('keeps at most three notes, most important first, and only known ones', () => {
    // Loose piece, pawn racing, queen early and a knight on the rim all at once.
    const busy = factsOf('4k3/8/P7/8/4B3/2n5/8/N3K3 w - - 0 1');
    expect(busy.notes.length).toBeLessThanOrEqual(MAX_NOTES);
    expect(busy.notes[0]).toBe('player-piece-loose');
    for (const note of busy.notes) expect(BOARD_NOTES).toContain(note);
  });
});
