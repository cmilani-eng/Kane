/** Workshop power-ups, the Cannon Queen and the Pregnant Queen: buying them, then every rule they add. */
import { describe, expect, it } from 'vitest';
import type { GamePanelSpec } from '../../presentation/ui/gamePanel';
import {
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  SHOP_POWERS,
  colorOf,
  emptyStock,
  frozenTurns,
  makePiece,
  otherColor,
  rankOf,
  typeOf,
  type Action,
  type AimedPower,
  type Color,
  type Position,
  type ShopPower,
  type Stock,
} from './chessCore';
import { createMatch, playAction, type TurnReport } from './chessMatch';
import { ChessMenus, type GameSetup } from './chessMenus';
import { seededRandom } from './chessRandom';
import { applyAction, findLegalAction, isDeadMaterial, isInCheck, legalActions, positionKey, positionStatus } from './chessRules';
import { noChoice, pressBoard, releaseBoard, tapPower } from './chessSelection';
import { STORAGE_KEY, emptyProgress, loadProgress, refundUpgrades, type Progress } from './chessStore';
import { destinations, move, position, sq } from './chessTestkit.testkit';
import { eventText, statusLines } from './chessText';
import { UPGRADE_IDS, maskOf, type UpgradeId } from './chessUpgrades';

const aim = (type: AimedPower, target: string): Action => ({ type, target: sq(target) });
const holding = (fen: string, stock: Partial<Record<ShopPower, number>>): Position => position(fen, { held: [stock, {}] });
const at = (pos: Position, square: string): number => pos.board[sq(square)]!;

/** Play one action in an Upgrades game and hand back the new position and the report. */
function play(pos: Position, action: Action): { pos: Position; report: TurnReport; captured: number[][] } {
  const result = playAction(createMatch({ mode: 'upgrades', position: pos }), action);
  if (!result) throw new Error(`Illegal in test: ${JSON.stringify(action)}`);
  return { pos: result.match.pos, report: result.report, captured: result.match.captured };
}

describe('buying power-ups', () => {
  function shop(initial: Partial<Progress>) {
    let progress: Progress = { ...emptyProgress(), ...initial };
    let open: GamePanelSpec | null = null;
    const started: GameSetup[] = [];
    const menus = new ChessMenus({
      progress: () => progress,
      remember: (change) => (progress = { ...progress, ...change }),
      open: (spec) => (open = spec),
      start: (setup) => started.push(setup),
      sound: () => undefined,
      seed: () => 1,
    });
    const press = (label: string, times = 1): void => {
      for (let i = 0; i < times; i++) open!.buttons.find((b) => b.label.replace(/^▸ | \(\d+\)$/g, '') === label)!.onClick();
    };
    return { menus, press, started, panel: () => open!, progress: () => progress };
  }

  it('sells nine Snipers, brings all nine to the game, and gives the computer none', () => {
    const game = shop({ points: 19 });
    game.menus.workshop('powers', '');
    game.press('Buy Sniper', 9);
    expect(game.progress()).toMatchObject({ points: 1, powers: { sniper: 9 } });
    expect(game.panel().result).toContain('9');
    game.press('Buy Sniper');
    expect(game.progress()).toMatchObject({ points: 1, powers: { sniper: 9 } });
    game.press('DONE');
    game.press('MEDIUM');
    expect(game.panel().copy).toContain('You: Sniper ×9');
    game.press('START');
    expect(game.started[0]!.powers).toEqual([{ ...emptyStock(), sniper: 9 }, emptyStock()]);
    expect(game.started[0]!.upgrades).toEqual([[], []]);
  });

  it('shares one budget between upgrades and power-ups for two players, and leaves the saved ones alone', () => {
    const game = shop({ points: 50, powers: { ...emptyStock(), recruit: 4 } });
    game.menus.opponents('upgrades');
    game.press('2 PLAYERS');
    game.press('Power-ups 3');
    game.press('Buy Turncoat', 3);
    expect(game.panel().pill).toBe('0 points to spend');
    game.press('NEXT PLAYER');
    game.press('Power-ups 1');
    game.press('Buy Sniper', 2);
    game.press('CLEAR PICKS');
    game.press('Power-ups 3');
    game.press('Buy Knighthood');
    game.press('START GAME');
    game.press('START');
    expect(game.started[0]!.powers).toEqual([
      { ...emptyStock(), turncoat: 2 },
      { ...emptyStock(), knighthood: 1 },
    ]);
    expect(game.progress()).toMatchObject({ points: 50, powers: { recruit: 4 } });
  });

  it('refunds in full, and survives bad saved data', () => {
    const start: Progress = { ...emptyProgress(), points: 0, powers: { ...emptyStock(), sniper: 2, turncoat: 1 } };
    expect(refundUpgrades(start)).toMatchObject({ points: 9, powers: emptyStock() });
    const saved = (powers: unknown) => ({
      getItem: (key: string) => (key === STORAGE_KEY ? JSON.stringify({ powers }) : null),
      setItem: () => undefined,
    });
    expect(loadProgress(saved({ sniper: 12, recruit: -1, turncoat: 'x', laser: 3 })).powers).toEqual({ ...emptyStock(), sniper: 12 });
    expect(loadProgress(saved(undefined)).powers).toEqual(emptyStock());
    expect(loadProgress(saved('lots')).powers).toEqual(emptyStock());
  });
});

describe('Workshop power-ups', () => {
  it('Sniper removes any enemy pawn, but nothing else', () => {
    const pos = holding('4k3/p2r4/8/8/8/8/P7/4K3 w - - 0 1', { sniper: 2 });
    for (const wrong of ['d7', 'e8', 'a2', 'c4']) expect(findLegalAction(pos, aim('sniper', wrong))).toBeNull();
    const shot = play(pos, aim('sniper', 'a7'));
    expect(at(shot.pos, 'a7')).toBe(0);
    expect(shot.pos.held[0].sniper).toBe(1);
    expect(shot.pos.turn).toBe(1);
    expect(shot.captured).toEqual([[PAWN], []]);
  });

  it('Sniper may save a king, but may not open a line to its own', () => {
    // The pawn on d2 gives check; with the pawn on e7 gone the rook on e8 would.
    expect(findLegalAction(holding('6k1/8/8/8/8/8/3p4/4K3 w - - 0 1', { sniper: 1 }), aim('sniper', 'd2'))).not.toBeNull();
    expect(findLegalAction(holding('4r1k1/4p3/8/8/8/8/8/4K3 w - - 0 1', { sniper: 1 }), aim('sniper', 'e7'))).toBeNull();
  });

  it('nine Snipers take nine pawns', () => {
    const pos = position('4k3/pppp1ppp/8/8/8/8/8/R3K3 w - - 0 1', { held: [{ sniper: 9 }, { recruit: 2 }] });
    let match = createMatch({ mode: 'upgrades', position: pos });
    const targets = ['a7', 'b7', 'c7', 'd7', 'f7', 'g7', 'h7', 'h5', 'g5'];
    const replies = [aim('recruit', 'h5'), aim('recruit', 'g5'), ...Array.from({ length: 7 }, (_, i) => move(i % 2 ? 'e7' : 'e8', i % 2 ? 'e8' : 'e7'))];
    targets.forEach((square, i) => {
      match = playAction(match, aim('sniper', square))!.match;
      match = playAction(match, replies[i]!)!.match;
    });
    expect(match.captured[0]).toHaveLength(9);
    expect(match.pos.held[0].sniper).toBe(0);
    expect(playAction(match, aim('sniper', 'a7'))).toBeNull();
  });

  it('Recruit puts a pawn on an empty square of your own rows 2 to 4', () => {
    const pos = holding('4k3/8/8/8/8/8/P7/4K3 w - - 5 1', { recruit: 1 });
    for (const wrong of ['a2', 'b1', 'b5']) expect(findLegalAction(pos, aim('recruit', wrong))).toBeNull();
    const after = play(pos, aim('recruit', 'b4')).pos;
    expect(at(after, 'b4')).toBe(makePiece(0, PAWN));
    expect(after.halfmove).toBe(0);
    const black = position('4k3/8/8/8/8/8/8/4K3 b - - 0 1', { held: [{}, { recruit: 1 }] });
    expect(findLegalAction(black, aim('recruit', 'b5'))).not.toBeNull();
    expect(findLegalAction(black, aim('recruit', 'b4'))).toBeNull();
  });

  it('Recruit keeps two bare kings playing', () => {
    expect(isDeadMaterial(holding('4k3/8/8/8/8/8/8/4K3 w - - 0 1', { recruit: 1 }))).toBe(false);
    expect(isDeadMaterial(holding('4k3/8/8/8/8/8/8/4K3 w - - 0 1', { sniper: 1 }))).toBe(true);
  });

  it('Turncoat makes an enemy pawn yours where it stands', () => {
    const after = play(holding('6k1/5p2/8/8/8/8/8/4K3 w - - 0 1', { turncoat: 1 }), aim('turncoat', 'f7'));
    expect(at(after.pos, 'f7')).toBe(makePiece(0, PAWN));
    expect(after.report).toMatchObject({ captured: null, check: true });
  });

  it('Knighthood turns your own pawn into a knight', () => {
    const pos = holding('4k3/p7/8/8/8/8/P7/4K3 w - - 0 1', { knighthood: 1 });
    expect(findLegalAction(pos, aim('knighthood', 'a7'))).toBeNull();
    expect(at(play(pos, aim('knighthood', 'a2')).pos, 'a2')).toBe(makePiece(0, KNIGHT));
  });

  it('Bomb destroys your piece and its neighbours, but no king and nothing shielded', () => {
    const pos = position('8/8/2kpq3/3Nr3/2P5/8/8/3K4 w - - 0 1', { held: [{ bomb: 1 }, {}], shielded: ['e5'] });
    for (const wrong of ['d1', 'e6', 'b2']) expect(findLegalAction(pos, aim('bomb', wrong))).toBeNull();
    const after = play(pos, aim('bomb', 'd5'));
    for (const gone of ['d5', 'd6', 'e6', 'c4']) expect(at(after.pos, gone), gone).toBe(0);
    expect(typeOf(at(after.pos, 'c6'))).toBe(KING);
    expect(typeOf(at(after.pos, 'e5'))).toBe(ROOK);
    expect(after.report.captured).toBe(QUEEN);
    expect(after.captured.map((list) => [...list].sort())).toEqual([[PAWN, QUEEN], [PAWN, KNIGHT]]);
  });

  it('Bomb may not open a line to your own king, and ends castling with a rook it destroys', () => {
    expect(findLegalAction(holding('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1', { bomb: 1 }), aim('bomb', 'e2'))).toBeNull();
    expect(play(holding('4k1Br/8/8/8/8/8/8/4K3 w k - 0 1', { bomb: 1 }), aim('bomb', 'g8')).pos.castling).toBe(0);
  });

  it('Clone copies a piece behind it, or in front, but never the king or queen', () => {
    const pos = holding('4k3/8/8/8/3R4/8/P7/1N1QK1N1 w - - 0 1', { clone: 1 });
    for (const wrong of ['d1', 'e1', 'e8']) expect(findLegalAction(pos, aim('clone', wrong))).toBeNull();
    expect(at(play(pos, aim('clone', 'd4')).pos, 'd3')).toBe(makePiece(0, ROOK));
    expect(at(play(pos, aim('clone', 'g1')).pos, 'g2')).toBe(makePiece(0, KNIGHT));
    // A pawn cannot stand on the first rank, so its copy goes in front.
    expect(at(play(pos, aim('clone', 'a2')).pos, 'a3')).toBe(makePiece(0, PAWN));
    expect(findLegalAction(holding('4k3/8/8/8/8/8/1P6/1N2K3 w - - 0 1', { clone: 1 }), aim('clone', 'b1'))).toBeNull();
    const black = position('4k3/8/8/3n4/8/8/8/4K3 b - - 0 1', { held: [{}, { clone: 1 }] });
    expect(at(play(black, aim('clone', 'd5')).pos, 'd6')).toBe(makePiece(1, KNIGHT));
  });

  it('Clone keeps a lone knight or bishop playing', () => {
    const fen = '4k3/8/8/8/8/8/8/2B1K3 w - - 0 1';
    expect(isDeadMaterial(position(fen))).toBe(true);
    expect(isDeadMaterial(holding(fen, { clone: 1 }))).toBe(false);
  });

  it('Shrink makes an enemy piece a pawn, off the end rows', () => {
    const fen = '3qk3/3r4/p7/8/3R4/8/8/4K3 w - - 0 1';
    const pos = holding(fen, { shrink: 1 });
    for (const wrong of ['d8', 'e8', 'a6', 'd4']) expect(findLegalAction(pos, aim('shrink', wrong))).toBeNull();
    expect(at(play(pos, aim('shrink', 'd7')).pos, 'd7')).toBe(makePiece(1, PAWN));
    expect(findLegalAction(position(fen, { held: [{ shrink: 1 }, {}], shielded: ['d7'] }), aim('shrink', 'd7'))).toBeNull();
  });

  it('King Swap takes the king out of check, and ends castling', () => {
    const fen = '4k3/4r3/8/8/8/N7/P7/R3K3 w Q - 0 1';
    const pos = holding(fen, { swap: 1 });
    // A pawn may not land on the first rank.
    for (const wrong of ['a2', 'e7']) expect(findLegalAction(pos, aim('swap', wrong))).toBeNull();
    const after = play(pos, aim('swap', 'a3')).pos;
    expect([typeOf(at(after, 'a3')), typeOf(at(after, 'e1')), after.kings[0], after.castling]).toEqual([KING, KNIGHT, sq('a3'), 0]);
    expect(findLegalAction(position(fen, { held: [{ swap: 1 }, {}], frozen: ['a3'] }), aim('swap', 'a3'))).toBeNull();
    // Not onto a square the enemy attacks.
    expect(findLegalAction(holding('r3k3/8/8/8/8/N7/8/4K3 w - - 0 1', { swap: 1 }), aim('swap', 'a3'))).toBeNull();
  });

  it('are aimed with a button and a tap', () => {
    const pos = holding('4k3/p2r4/8/8/8/8/P7/4K3 w - - 0 1', { sniper: 1 });
    const aiming = tapPower(pos, noChoice(), 'sniper', true);
    expect([...aiming.targets.keys()]).toEqual([sq('a7')]);
    expect(statusLines(createMatch({ mode: 'upgrades', position: pos }), setup, aiming, true, '').detail).toContain('Sniper');
    const down = pressBoard(pos, aiming, sq('a7'));
    expect(releaseBoard(pos, down.choice, down.press, sq('a7')).action).toEqual(aim('sniper', 'a7'));
  });

  it('sell the four orb powers too, which work beside upgrades', () => {
    const powers: [Stock, Stock] = [{ ...emptyStock(), freeze: 1, shield: 1, double: 1, teleport: 1 }, emptyStock()];
    const dealt = createMatch({ mode: 'upgrades', upgrades: [maskOf(['amazon']), 0], powers });
    const frozen = playAction(dealt, aim('freeze', 'd8'))!.match;
    expect(frozen.pos.held[0]).toEqual({ ...powers[0], freeze: 0 });
    expect(frozenTurns(frozen.pos.board[sq('d8')]!)).toBe(5);
    const kinds = new Set(legalActions(dealt.pos).map((a) => (a.type === 'move' && a.double ? 'double' : a.type)));
    expect(kinds).toEqual(new Set(['move', 'freeze', 'shield', 'double', 'teleport']));
  });

  it('keep two bishops on one square colour playing while a Teleport is held', () => {
    const fen = '4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1';
    expect(isDeadMaterial(position(fen))).toBe(true);
    expect(isDeadMaterial(holding(fen, { teleport: 1 }))).toBe(false);
  });

  it('are only dealt in Upgrades games, and count in the repetition key', () => {
    const powers: [typeof stock, typeof stock] = [stock, stock];
    expect(createMatch({ mode: 'upgrades', powers }).pos.held[0].sniper).toBe(11);
    expect(createMatch({ mode: 'classic', powers }).pos.held[0].sniper).toBe(0);
    const key = (sniper: number, recruit: number): string => positionKey(holding('4k3/8/8/8/8/8/8/4K3 w - - 0 1', { sniper, recruit }));
    expect(key(1, 12)).not.toBe(key(11, 2));
  });
});

const stock = { ...emptyStock(), sniper: 11 };
const setup: GameSetup = { mode: 'upgrades', vsComputer: true, level: 'easy', human: 0, upgrades: [[], []] };
const black = (...ids: UpgradeId[]): { upgrades: [UpgradeId[], UpgradeId[]] } => ({ upgrades: [[], ids] });
const white = (...ids: UpgradeId[]): { upgrades: [UpgradeId[], UpgradeId[]] } => ({ upgrades: [ids, []] });

describe('Cannon Queen', () => {
  it('destroys whatever captures her', () => {
    const pos = position('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', black('cannonQueen'));
    const after = play(pos, move('d1', 'd5'));
    expect(at(after.pos, 'd5')).toBe(0);
    expect(at(after.pos, 'd1')).toBe(0);
    expect(after.report).toMatchObject({ captured: QUEEN, blasted: ROOK });
    expect(after.captured).toEqual([[QUEEN], [ROOK]]);
    expect(eventText(move('d1', 'd5'), after.report, setup, 0)).toContain('Cannon Queen');
    // Without the upgrade it is an ordinary capture.
    expect(at(play(position('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1'), move('d1', 'd5')).pos, 'd5')).toBe(makePiece(0, ROOK));
  });

  it('cannot be captured by a king, which can make it checkmate', () => {
    const fen = '4k3/8/8/8/8/8/3q4/4K3 w - - 0 1';
    expect(destinations(position(fen), 'e1')).toContain('d2');
    expect(destinations(position(fen, black('cannonQueen')), 'e1')).not.toContain('d2');
    const corner = '7k/8/8/8/8/8/6q1/7K w - - 0 1';
    expect(positionStatus(position(corner))).toBe('check');
    expect(positionStatus(position(corner, black('cannonQueen')))).toBe('checkmate');
  });

  it('may not be captured by a piece that was shielding its own king', () => {
    // The rook leaves the e-file for good, so the rook on e8 would give check.
    const pos = position('4r2k/8/8/8/8/8/1q2R3/4K3 w - - 0 1', black('cannonQueen'));
    expect(findLegalAction(pos, move('e2', 'b2'))).toBeNull();
    // On the file itself: she is captured on e4, both go, and the rook behind her gives check.
    const file = position('4r2k/8/8/8/4q3/8/4R3/4K3 w - - 0 1', black('cannonQueen'));
    expect(findLegalAction(file, move('e2', 'e4'))).toBeNull();
    expect(findLegalAction(position('4r2k/8/8/8/4q3/8/4R3/4K3 w - - 0 1'), move('e2', 'e4'))).not.toBeNull();
  });

  it('gives a capturing pawn no promotion', () => {
    const pos = position('3q3k/4P3/8/8/8/8/8/4K3 w - - 0 1', black('cannonQueen'));
    expect(findLegalAction(pos, move('e7', 'd8', { promo: QUEEN }))).toBeNull();
    const after = play(pos, move('e7', 'd8'));
    expect(at(after.pos, 'd8')).toBe(0);
    expect(after.report.blasted).toBe(PAWN);
  });
});

describe('Pregnant Queen', () => {
  it('brings what she captures to her side, behind her', () => {
    const after = play(position('4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', white('pregnant')), move('d1', 'd5'));
    expect(at(after.pos, 'd5')).toBe(makePiece(0, QUEEN));
    expect(at(after.pos, 'd4')).toBe(makePiece(0, ROOK));
    expect(after.report).toMatchObject({ captured: ROOK, born: { square: sq('d4'), piece: ROOK } });
    expect(eventText(move('d1', 'd5'), after.report, setup, 0)).toContain('Rook on d4');
  });

  it('uses the square she just left, and "behind" is towards her own side for Black too', () => {
    const next = play(position('4k3/8/8/3r4/3Q4/8/8/4K3 w - - 0 1', white('pregnant')), move('d4', 'd5'));
    expect(at(next.pos, 'd4')).toBe(makePiece(0, ROOK));
    const dark = play(position('3qk3/8/8/8/3N4/8/8/4K3 b - - 0 1', black('pregnant')), move('d8', 'd4'));
    expect(at(dark.pos, 'd5')).toBe(makePiece(1, KNIGHT));
  });

  it('uses the square in front when the one behind is taken or off the board, else brings nothing', () => {
    const taken = play(position('4k3/8/8/3r4/3P4/8/8/3QK2Q w - - 0 1', white('pregnant')), move('h1', 'd5'));
    expect(at(taken.pos, 'd6')).toBe(makePiece(0, ROOK));
    const edge = play(position('7k/8/8/8/8/8/8/r2QK3 w - - 0 1', white('pregnant')), move('d1', 'a1'));
    expect(at(edge.pos, 'a2')).toBe(makePiece(0, ROOK));
    const full = play(position('4k3/8/3p4/3r4/3P4/8/8/4K2Q w - - 0 1', white('pregnant')), move('h1', 'd5'));
    expect(full.report).toMatchObject({ captured: ROOK, born: null });
  });

  it('never leaves a pawn on the first or last row', () => {
    const low = play(position('4k3/8/8/8/8/8/p7/3QK3 w - - 0 1', white('pregnant')), move('d1', 'd2'));
    expect(low.report.born).toBeNull();
    const front = play(position('4k3/8/8/8/2Q5/8/p7/4K3 w - - 0 1', white('pregnant')), move('c4', 'a2'));
    expect(at(front.pos, 'a1')).toBe(0);
    expect(at(front.pos, 'a3')).toBe(makePiece(0, PAWN));
  });

  it('dies with a Cannon Queen and brings nothing', () => {
    const pos = position('4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1', { upgrades: [['pregnant'], ['cannonQueen']] });
    const after = play(pos, move('d1', 'd5'));
    expect(after.report).toMatchObject({ captured: QUEEN, blasted: QUEEN, born: null });
    expect(after.pos.board.filter((p) => p)).toHaveLength(2);
  });

  it('counts as a check when the new piece gives it', () => {
    // The captured knight lands on d6, where it attacks e8.
    const after = play(position('4k3/3n4/8/8/8/8/8/3Q2K1 w - - 0 1', white('pregnant')), move('d1', 'd7'));
    expect(at(after.pos, 'd6')).toBe(makePiece(0, KNIGHT));
    expect(after.report.check).toBe(true);
  });
});

describe('random Upgrades games with everything in play never break the rules', () => {
  it('keeps both kings safe, and pawns off the end rows', () => {
    const random = seededRandom(99);
    const everything = maskOf(UPGRADE_IDS);
    const seen = { power: 0, halves: 0, blasted: 0, born: 0 };
    const used = new Set<string>();
    for (let game = 0; game < 60; game++) {
      const full = Object.fromEntries(SHOP_POWERS.map((kind) => [kind, 2])) as Stock;
      let match = createMatch({ mode: 'upgrades', upgrades: [everything, everything], powers: [full, full], seed: game + 1 });
      for (let ply = 0; ply < 90 && !match.outcome; ply++) {
        const actions = legalActions(match.pos);
        const powers = actions.filter((a) => a.type !== 'move');
        const captures = actions.filter((a) => a.type === 'move' && match.pos.board[a.to]);
        const pool = powers.length && random() < 0.15 ? powers : captures.length && random() < 0.4 ? captures : actions;
        const mover = match.pos.turn;
        const before = match.pos.board.slice();
        const action = pool[Math.floor(random() * pool.length)]!;
        applyAction(match.pos, action);
        expect(match.pos.board).toEqual(before);
        const { match: next, report } = playAction(match, action)!;
        match = next;
        if (action.type !== 'move') seen.power++;
        used.add(action.type === 'move' && action.double ? 'double' : action.type);
        if (report.blasted) seen.blasted++;
        if (report.born) seen.born++;
        expect(report.blasted).not.toBe(KING);
        expect(isInCheck(match.pos, mover)).toBe(false);
        if (!report.turnEnded) seen.halves++;
        expect(match.pos.turn).toBe(report.turnEnded ? otherColor(mover) : mover);
        for (const color of [0, 1] as Color[]) {
          expect(match.pos.board[match.pos.kings[color]]).toBe(makePiece(color, KING));
          expect(SHOP_POWERS.every((kind) => match.pos.held[color][kind] >= 0)).toBe(true);
        }
        match.pos.board.forEach((piece, square) => {
          if ((piece & 7) !== PAWN) return;
          expect([0, 7], `pawn of ${colorOf(piece)}`).not.toContain(rankOf(square));
        });
      }
    }
    expect(seen.power).toBeGreaterThan(100);
    expect([...used].sort()).toEqual(['move', ...SHOP_POWERS].sort());
    expect(seen.halves).toBeGreaterThan(20);
    expect(seen.blasted).toBeGreaterThan(10);
    expect(seen.born).toBeGreaterThan(10);
  }, 120_000);
});
