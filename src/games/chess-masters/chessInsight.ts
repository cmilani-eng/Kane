/**
 * Chess Masters — what the talking bot is allowed to know about the board. The facts are worked
 * out here, in code, from the real position (material, the last move, pieces left loose, a knight
 * on the rim...), so the persona's jokes are about what is really on the board and it cannot make
 * up moves. Only small fixed values go to the server: enums, a square name and two numbers.
 *
 * Called by: chessBanter.ts, ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessInsight.test.ts
 */
import {
  BISHOP,
  KING,
  KNIGHT,
  PAWN,
  QUEEN,
  ROOK,
  WHITE,
  colorOf,
  fileOf,
  otherColor,
  rankOf,
  squareAt,
  squareName,
  typeOf,
  type Color,
  type PieceType,
  type Position,
} from './chessCore';
import { PIECE_VALUE } from './chessEval';
import type { Match } from './chessMatch';
import { isAttacked } from './chessRules';

export type PieceWord = 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn' | 'king';

export type BoardPhase = 'opening' | 'middlegame' | 'endgame';

/** Things the bot may joke about. Listed in the order they are worth mentioning. */
export const BOARD_NOTES = [
  'player-piece-loose',
  'bot-piece-loose',
  'trade',
  'player-pawn-racing',
  'player-queen-early',
  'player-king-stuck',
  'player-pieces-asleep',
  'player-knight-on-rim',
] as const;
export type BoardNote = (typeof BOARD_NOTES)[number];

/** At most this many notes go with one remark. */
export const MAX_NOTES = 3;

export interface LastMove {
  by: 'player' | 'bot';
  piece: PieceWord;
  /** The square it landed on, like "f3". */
  to: string;
  captured?: PieceWord;
  check?: boolean;
  castled?: boolean;
  promoted?: boolean;
}

export interface BoardFacts {
  phase: BoardPhase;
  /** Material in whole pawns, positive when the player is ahead, clamped to -9..9. */
  balance: number;
  /** Completed turns (each side's move counts as one). */
  turns: number;
  last?: LastMove;
  notes: BoardNote[];
}

const PIECE_WORDS: Readonly<Record<PieceType, PieceWord>> = {
  [PAWN]: 'pawn',
  [KNIGHT]: 'knight',
  [BISHOP]: 'bishop',
  [ROOK]: 'rook',
  [QUEEN]: 'queen',
  [KING]: 'king',
};

const OPENING_TURNS = 14;
/** Both sides' knights, bishops, rooks and queens at the start add up to 6,400. */
const ENDGAME_MATERIAL = 2400;
const MAX_BALANCE = 9;

const homeRank = (color: Color): number => (color === WHITE ? 0 : 7);
/** 0 on a side's own back rank, 7 on the far one. */
const relativeRank = (color: Color, square: number): number => (color === WHITE ? rankOf(square) : 7 - rankOf(square));

interface Count {
  /** Player's material minus the bot's, in centipawns. */
  diff: number;
  /** Knights, bishops, rooks and queens of both sides. */
  heavy: number;
}

function countMaterial(pos: Position, human: Color): Count {
  let diff = 0;
  let heavy = 0;
  for (const piece of pos.board) {
    if (!piece) continue;
    const type = typeOf(piece);
    const value = PIECE_VALUE[type] ?? 0;
    diff += colorOf(piece) === human ? value : -value;
    if (type !== PAWN && type !== KING) heavy += value;
  }
  return { diff, heavy };
}

function phaseOf(turns: number, heavy: number): BoardPhase {
  if (heavy <= ENDGAME_MATERIAL) return 'endgame';
  return turns <= OPENING_TURNS ? 'opening' : 'middlegame';
}

/** True when `side` has a knight, bishop, rook or queen that the other side can take for free. */
function hasLoosePiece(pos: Position, side: Color): boolean {
  const other = otherColor(side);
  for (let square = 0; square < 64; square++) {
    const piece = pos.board[square]!;
    if (!piece || colorOf(piece) !== side) continue;
    const type = typeOf(piece);
    if (type === PAWN || type === KING) continue;
    if (isAttacked(pos, square, other) && !isAttacked(pos, square, side)) return true;
  }
  return false;
}

function piecesOf(pos: Position, side: Color, type: PieceType): number[] {
  const found: number[] = [];
  for (let square = 0; square < 64; square++) {
    const piece = pos.board[square]!;
    if (piece && colorOf(piece) === side && typeOf(piece) === type) found.push(square);
  }
  return found;
}

function notesFor(match: Match, human: Color): BoardNote[] {
  const { pos, turns, log } = match;
  const bot = otherColor(human);
  const home = homeRank(human);
  const found = new Set<BoardNote>();

  if (hasLoosePiece(pos, human)) found.add('player-piece-loose');
  if (hasLoosePiece(pos, bot)) found.add('bot-piece-loose');

  const last = log[log.length - 1];
  const before = log[log.length - 2];
  if (last?.captured && before?.captured && last.color !== before.color) found.add('trade');

  if (piecesOf(pos, human, PAWN).some((square) => relativeRank(human, square) >= 5)) found.add('player-pawn-racing');

  const queens = piecesOf(pos, human, QUEEN);
  if (turns <= 10 && queens.length > 0 && queens.every((square) => square !== squareAt(3, home))) {
    found.add('player-queen-early');
  }

  if (turns >= 16 && pos.kings[human] === squareAt(4, home)) found.add('player-king-stuck');

  const asleep = [...piecesOf(pos, human, KNIGHT), ...piecesOf(pos, human, BISHOP)].filter(
    (square) => rankOf(square) === home && [1, 2, 5, 6].includes(fileOf(square)),
  );
  if (turns >= 12 && asleep.length >= 2) found.add('player-pieces-asleep');

  if (piecesOf(pos, human, KNIGHT).some((square) => fileOf(square) === 0 || fileOf(square) === 7)) {
    found.add('player-knight-on-rim');
  }

  return BOARD_NOTES.filter((note) => found.has(note)).slice(0, MAX_NOTES);
}

function lastMoveOf(match: Match, human: Color): LastMove | undefined {
  const entry = match.log[match.log.length - 1];
  if (!entry || entry.action.type !== 'move') return undefined;
  const { action } = entry;
  const move: LastMove = {
    by: entry.color === human ? 'player' : 'bot',
    piece: PIECE_WORDS[entry.piece],
    to: squareName(action.to),
  };
  if (entry.captured) move.captured = PIECE_WORDS[entry.captured];
  if (entry.check) move.check = true;
  if (action.flag === 'castle') move.castled = true;
  if (action.promo !== undefined) move.promoted = true;
  return move;
}

/** What the bot may say something about, for the match as it stands. */
export function boardFacts(match: Match, human: Color): BoardFacts {
  const { diff, heavy } = countMaterial(match.pos, human);
  const facts: BoardFacts = {
    phase: phaseOf(match.turns, heavy),
    balance: Math.max(-MAX_BALANCE, Math.min(MAX_BALANCE, Math.round(diff / 100))),
    turns: Math.min(match.turns, 999),
    notes: notesFor(match, human),
  };
  const last = lastMoveOf(match, human);
  if (last) facts.last = last;
  return facts;
}
