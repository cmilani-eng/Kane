/** The art has a drawing for every piece, and uses no Unicode chess characters or emoji. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AMAZON_QUEEN, CANNON_QUEEN, PIECE_SHAPES, PREGNANT_QUEEN, SPEAR_PAWN, shapeFor, starredUpgrades, type PieceShape } from './chessPieceShapes';
import { KNIGHT, PAWN, POWER_KINDS, QUEEN } from './chessCore';
import { maskOf } from './chessUpgrades';
import { POWER_COLORS, drawBotAvatar } from './chessArt';
import { CATALOGS } from '../../i18n';
import { LEVELS } from './chessUpgrades';

const CHESS_OR_EMOJI = /[♔-♟]|\p{Extended_Pictographic}/u;

const allPaths = (shape: PieceShape): string[] => [
  ...shape.parts,
  ...(shape.gold?.behind ?? []),
  ...(shape.gold?.front ?? []),
  ...(shape.gold?.lines ?? []),
  ...(shape.lines ?? []),
];

describe('chess art', () => {
  it('has its own drawing for all six pieces', () => {
    expect(Object.keys(PIECE_SHAPES)).toEqual(['1', '2', '3', '4', '5', '6']);
    for (const shape of Object.values(PIECE_SHAPES)) {
      expect(shape.parts.length).toBeGreaterThan(0);
      for (const d of [...shape.parts, ...(shape.lines ?? [])]) expect(d).toMatch(/^M-?\d/);
    }
    const drawings = Object.values(PIECE_SHAPES).map((s) => s.parts.join());
    expect(new Set(drawings).size).toBe(6);
  });

  it('gives a Spearhead pawn a drawing of its own, unlike every other piece', () => {
    expect(shapeFor(PAWN, maskOf(['spearhead']))).toBe(SPEAR_PAWN);
    expect(shapeFor(PAWN, maskOf(['spearhead', 'sidestep']))).toBe(SPEAR_PAWN);
    expect(shapeFor(PAWN, maskOf(['sidestep']))).toBe(PIECE_SHAPES[PAWN]);
    expect(shapeFor(KNIGHT, maskOf(['spearhead']))).toBe(PIECE_SHAPES[KNIGHT]);
    expect(SPEAR_PAWN.gold?.front).toHaveLength(1);
    for (const d of allPaths(SPEAR_PAWN)) expect(d).toMatch(/^M-?\d/);
    const others = Object.values(PIECE_SHAPES).map((s) => s.parts.join());
    expect(others).not.toContain(SPEAR_PAWN.parts.join());
  });

  it('turns an Amazon queen into a crowned war horse, unlike the queen and the knight', () => {
    expect(shapeFor(QUEEN, maskOf(['amazon']))).toBe(AMAZON_QUEEN);
    expect(shapeFor(QUEEN, maskOf(['spearhead', 'trot']))).toBe(PIECE_SHAPES[QUEEN]);
    expect(shapeFor(KNIGHT, maskOf(['amazon']))).toBe(PIECE_SHAPES[KNIGHT]);
    // A gold mane flying behind the horse's head, and a gold crown on top of it.
    expect(AMAZON_QUEEN.gold?.behind?.length).toBeGreaterThan(0);
    expect(AMAZON_QUEEN.gold?.front?.length).toBeGreaterThan(0);
    for (const d of allPaths(AMAZON_QUEEN)) expect(d).toMatch(/^M-?\d/);
    for (const other of [PIECE_SHAPES[QUEEN], PIECE_SHAPES[KNIGHT]]) {
      expect(AMAZON_QUEEN.parts.join()).not.toBe(other.parts.join());
    }
    expect(starredUpgrades(QUEEN, maskOf(['amazon']))).toEqual([]);
  });

  it('draws the Cannon Queen and the Pregnant Queen, and stars the ones that do not fit in the drawing', () => {
    expect(shapeFor(QUEEN, maskOf(['cannonQueen']))).toBe(CANNON_QUEEN);
    expect(shapeFor(QUEEN, maskOf(['pregnant']))).toBe(PREGNANT_QUEEN);
    for (const shape of [CANNON_QUEEN, PREGNANT_QUEEN]) for (const d of allPaths(shape)) expect(d).toMatch(/^M-?\d/);
    expect(starredUpgrades(QUEEN, maskOf(['pregnant']))).toEqual([]);
    expect(starredUpgrades(QUEEN, maskOf(['cannonQueen', 'pregnant', 'royalVault']))).toEqual(['royalVault', 'pregnant']);
  });

  it('keeps the star for upgrades the drawing does not already show', () => {
    expect(starredUpgrades(PAWN, maskOf(['spearhead']))).toEqual([]);
    expect(starredUpgrades(PAWN, maskOf(['spearhead', 'sidestep']))).toEqual(['sidestep']);
    expect(starredUpgrades(KNIGHT, maskOf(['trot', 'longLeap', 'spearhead']))).toEqual(['trot', 'longLeap']);
  });

  it('colours every power-up differently', () => {
    expect(new Set(POWER_KINDS.map((k) => POWER_COLORS[k])).size).toBe(POWER_KINDS.length);
  });

  it('has a bot portrait drawer for Easy, Medium and Hard', () => {
    expect(LEVELS).toEqual(['easy', 'medium', 'hard']);
    expect(typeof drawBotAvatar).toBe('function');
  });

  it('never leans on Unicode chess characters or emoji', () => {
    const folder = resolve(import.meta.dirname);
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.ts') && !f.includes('.test'))) {
      expect(readFileSync(resolve(folder, file), 'utf8'), file).not.toMatch(CHESS_OR_EMOJI);
    }
    for (const catalog of Object.values(CATALOGS)) {
      for (const [key, value] of Object.entries(catalog)) {
        if (key.startsWith('chess.') || key === 'hub.chess.blurb') expect(value, key).not.toMatch(CHESS_OR_EMOJI);
      }
    }
  });
});
