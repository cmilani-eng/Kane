/**
 * Chess Masters — the original piece drawings, as SVG path data in a 100 × 100 box. The board
 * draws them with Path2D (never Unicode chess characters, which can turn into emoji or differ
 * between devices), and public/covers/chess-masters.svg uses the same shapes. An upgrade that
 * changes a piece's drawing lives here too; every other upgrade is marked with a star.
 *
 * Called by: src/games/chess-masters/chessArt.ts
 * Tested by: src/games/chess-masters/chessArt.test.ts
 */
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK, type PieceType } from './chessCore';
import { abilitiesOfPiece, type UpgradeId } from './chessUpgrades';

export interface PieceShape {
  /** Filled and outlined, back to front. */
  parts: readonly string[];
  /** Thin lines drawn on top (a mane, a bishop's slit). */
  lines?: readonly string[];
  /** Small solid dots on top (eyes). */
  dots?: readonly (readonly [number, number, number])[];
  /** Gold pieces that show an upgrade: behind the parts, on top of them, and lines on those. */
  gold?: { behind?: readonly string[]; front?: readonly string[]; lines?: readonly string[] };
}

const circle = (x: number, y: number, r: number): string =>
  `M${x - r} ${y} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;

const PLINTH = 'M22 91 L22 84 Q22 79 28 79 L72 79 Q78 79 78 84 L78 91 Z';
const PAWN_BODY = 'M31 79 C37 69 43 62 43 51 L57 51 C57 62 63 69 69 79 Z';
const PAWN_COLLAR = 'M35 52 Q35 46 42 46 L58 46 Q65 46 65 52 Q58 56 50 56 Q42 56 35 52 Z';
const QUEEN_SKIRT = 'M30 79 C35 71 36 65 36 59 L64 59 C64 65 65 71 70 79 Z';
const QUEEN_BAND = 'M36 66 L64 66';
const QUEEN_CROWN = 'M35 60 L23 27 L39 45 L40 19 L50 42 L60 19 L61 45 L77 27 L65 60 Z';
const QUEEN_TIPS = [circle(23, 25, 5), circle(40, 17, 5), circle(60, 17, 5), circle(77, 25, 5)];

export const PIECE_SHAPES: Readonly<Record<PieceType, PieceShape>> = {
  [PAWN]: {
    parts: [PAWN_BODY, PAWN_COLLAR, circle(50, 34, 13), PLINTH],
  },
  [KNIGHT]: {
    parts: [
      'M31 79 C30 66 38 58 49 51 C43 51 38 54 33 58 C28 62 20 57 20 51 C21 44 28 39 33 32 C36 27 39 23 43 21 L42 9 L53 18 C68 20 77 34 77 51 C77 63 70 70 71 79 Z',
      PLINTH,
    ],
    lines: ['M56 25 C66 32 69 46 64 61', 'M24 55 Q29 55 33 52'],
    dots: [
      [43, 32, 3.2],
      [26, 49, 1.8],
    ],
  },
  [BISHOP]: {
    parts: [
      'M33 79 C41 72 43 67 43 61 L57 61 C57 67 59 72 67 79 Z',
      'M36 62 Q36 56 43 56 L57 56 Q64 56 64 62 Z',
      'M50 19 C65 29 69 42 63 50 C61 54 58 55 58 57 L42 57 C42 55 39 54 37 50 C31 42 35 29 50 19 Z',
      circle(50, 14, 5.5),
      PLINTH,
    ],
    lines: ['M58 29 L47 42'],
  },
  [ROOK]: {
    parts: [
      'M31 79 L35 43 L65 43 L69 79 Z',
      'M28 37 L28 17 L38 17 L38 25 L45 25 L45 17 L55 17 L55 25 L62 25 L62 17 L72 17 L72 37 Z',
      'M28 46 L28 36 L72 36 L72 46 Z',
      PLINTH,
    ],
    lines: ['M35 70 L65 70'],
  },
  [QUEEN]: {
    parts: [
      QUEEN_SKIRT,
      QUEEN_CROWN,
      ...QUEEN_TIPS,
      PLINTH,
    ],
    lines: [QUEEN_BAND],
  },
  [KING]: {
    parts: [
      'M30 79 C35 71 36 64 36 55 L64 55 C64 64 65 71 70 79 Z',
      'M46 6 L54 6 L54 13 L61 13 L61 21 L54 21 L54 38 L46 38 L46 21 L39 21 L39 13 L46 13 Z',
      'M36 57 C20 49 20 31 35 30 C42 30 48 34 50 40 C52 34 58 30 65 30 C80 31 80 49 64 57 Z',
      PLINTH,
    ],
    lines: ['M36 65 L64 65'],
  },
};

/**
 * A pawn with Spearhead: its round head is a spear's blade. The edges are straight and the
 * point is sharp, so it cannot be mistaken for the bishop's rounded mitre.
 */
export const SPEAR_PAWN: PieceShape = {
  parts: [PAWN_BODY, PAWN_COLLAR, PLINTH],
  gold: { front: ['M50 4 L69 31 L55 39 L55 48 L45 48 L45 39 L31 31 Z'], lines: ['M50 11 L50 42'] },
};

/**
 * A queen with Amazon, who also jumps like a knight: a war horse's head on the queen's skirt,
 * with a flame of a gold mane flying behind it and a gold crown set between its ears.
 */
export const AMAZON_QUEEN: PieceShape = {
  parts: [
    QUEEN_SKIRT,
    'M36 60 C35 51 41 46 49 41 C45 41 41 43 38 45 C34 49 27 46 27 41 C28 36 33 33 36 29 C38 26 40 23 43 22 L42 13 L51 20 C63 21 70 30 70 42 C70 50 64 54 65 60 Z',
    'M32 65 Q32 58 39 58 L61 58 Q68 58 68 65 Z',
    PLINTH,
  ],
  lines: ['M36 71 L64 71', 'M30 43 Q34 44 37 41'],
  dots: [
    [43, 30, 2.6],
    [31, 39, 1.4],
  ],
  gold: {
    behind: [
      'M52 20 C63 11 78 13 88 22 C80 21 74 24 72 28 C81 28 89 35 91 45 C83 40 77 40 72 42 C80 47 83 55 80 63 C75 55 68 53 60 54 Z',
    ],
    front: ['M50 21 L47 8 L55 13 L60 3 L64 14 L73 10 L66 25 Z', circle(47, 8, 2.8), circle(60, 3.6, 2.8), circle(73, 10, 2.8)],
  },
};

/** A queen with Cannon Queen: a gold cannon on a wheel stands across her skirt, ready to fire back. */
export const CANNON_QUEEN: PieceShape = {
  parts: [QUEEN_SKIRT, QUEEN_CROWN, ...QUEEN_TIPS, PLINTH],
  gold: {
    front: ['M20 66 Q16 76 26 79 L80 63 L83 68 L92 65 L85 43 L76 46 L77 51 Z', circle(42, 80, 12)],
    lines: ['M42 69 L42 91', 'M31 80 L53 80'],
  },
};

/** A queen with Pregnant Queen: a big round belly with a gold heart on it. */
export const PREGNANT_QUEEN: PieceShape = {
  parts: [QUEEN_SKIRT, QUEEN_CROWN, ...QUEEN_TIPS, PLINTH, circle(50, 67, 20)],
  gold: { front: ['M50 81 C33 69 38 55 50 62 C62 55 67 69 50 81 Z'] },
};

/** Upgrades you can see in the drawing itself. A piece with several of these shows the first. */
const OWN_DRAWINGS: Partial<Record<UpgradeId, PieceShape>> = {
  spearhead: SPEAR_PAWN,
  amazon: AMAZON_QUEEN,
  cannonQueen: CANNON_QUEEN,
  pregnant: PREGNANT_QUEEN,
};

/** The upgrade that gives a piece its drawing, if any. */
const drawnUpgrade = (type: PieceType, upgrades: number): UpgradeId | undefined =>
  abilitiesOfPiece(upgrades, type).find((id) => OWN_DRAWINGS[id]);

/** The drawing for a piece, given its side's upgrades. */
export function shapeFor(type: PieceType, upgrades: number): PieceShape {
  const id = drawnUpgrade(type, upgrades);
  return (id && OWN_DRAWINGS[id]) ?? PIECE_SHAPES[type];
}

/** The piece's upgrades that its drawing does not show: what the star stands for. */
export const starredUpgrades = (type: PieceType, upgrades: number): UpgradeId[] =>
  abilitiesOfPiece(upgrades, type).filter((id) => id !== drawnUpgrade(type, upgrades));
