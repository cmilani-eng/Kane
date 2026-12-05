/**
 * Chess Masters — the original piece drawings, as SVG path data in a 100 × 100 box. The board
 * draws them with Path2D (never Unicode chess characters, which can turn into emoji or differ
 * between devices), and public/covers/chess-masters.svg uses the same shapes. An upgrade that
 * changes a piece's drawing lives here too; every other upgrade is marked with a star.
 * Spearhead, Trot and Amazon each have their own drawing. A piece type has at most one.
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
      'M35 60 L23 27 L39 45 L40 19 L50 42 L60 19 L61 45 L77 27 L65 60 Z',
      circle(23, 25, 5),
      circle(40, 17, 5),
      circle(60, 17, 5),
      circle(77, 25, 5),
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
 * A knight with Trot: a whole horse caught mid-stride, not the usual head. One foreleg is
 * lifted, and the gold tack (tail, saddle, bridle and raised hoof) is the costume.
 */
export const TROT_KNIGHT: PieceShape = {
  parts: [
    'M22 40 C20 34 26 26 34 24 C32 16 36 10 42 16 L48 22 C54 20 60 26 64 34 C70 38 76 40 80 46 C88 50 86 60 80 66 L82 79 L70 79 L68 62 C58 66 48 68 42 64 L40 79 L30 79 L32 58 C26 54 22 48 22 40 Z',
    PLINTH,
  ],
  lines: ['M44 22 C52 26 58 30 66 38'],
  dots: [
    [34, 30, 2.4],
    [24, 38, 1.3],
  ],
  gold: {
    behind: ['M78 48 C92 34 98 48 90 60 C86 68 78 62 74 56 Z'],
    front: [
      'M38 64 C28 56 12 62 14 54 C16 48 26 48 28 54 C32 60 36 60 42 62 Z',
      'M58 40 L72 42 L70 52 L56 50 Z',
    ],
    lines: ['M24 36 Q30 40 36 34', 'M12 54 C12 60 26 60 26 52'],
  },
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

/** Upgrades you can see in the drawing itself. A piece type has at most one of these. */
const OWN_DRAWINGS: Partial<Record<UpgradeId, PieceShape>> = {
  spearhead: SPEAR_PAWN,
  trot: TROT_KNIGHT,
  amazon: AMAZON_QUEEN,
};

/** The drawing for a piece, given its side's upgrades. */
export const shapeFor = (type: PieceType, upgrades: number): PieceShape =>
  abilitiesOfPiece(upgrades, type)
    .map((id) => OWN_DRAWINGS[id])
    .find((shape) => shape !== undefined) ?? PIECE_SHAPES[type];

/** The piece's upgrades that its drawing does not show: what the star stands for. */
export const starredUpgrades = (type: PieceType, upgrades: number): UpgradeId[] =>
  abilitiesOfPiece(upgrades, type).filter((id) => !OWN_DRAWINGS[id]);
