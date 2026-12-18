/**
 * Chess Masters — which release counts as a tap on a button beside the board.
 * Phaser sends a pointer release to whatever lies under it, wherever the press began. A piece
 * can be dragged, so letting go over Flip, Menu or a power-up key must not press it. A tap only
 * counts when the press began on the same key. Keys are named, not remembered as objects, so a
 * press survives the side panel being redrawn between pressing and letting go.
 *
 * Called by: src/games/chess-masters/chessHud.ts
 * Tested by: src/games/chess-masters/chessTap.test.ts
 */
export interface TapGuard {
  down(key: string): void;
  /** The pointer left the key. */
  out(key: string): void;
  /** True when this release finishes a tap that began on the same key. */
  up(key: string): boolean;
}

export function createTapGuard(): TapGuard {
  let pressed: string | null = null;
  return {
    down: (key) => {
      pressed = key;
    },
    out: (key) => {
      if (pressed === key) pressed = null;
    },
    up: (key) => {
      const tapped = pressed === key;
      pressed = null;
      return tapped;
    },
  };
}
