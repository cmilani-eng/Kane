/**
 * A click that only counts when the press began on the same button.
 *
 * Phaser sends a pointer release to whatever is under the finger, wherever the press began. So a
 * child who drags something in a game and lets go over the "← Games" pill, or over a panel key,
 * would trigger it by accident (leaving the game and losing the work). Wire `down` to
 * `pointerdown`, `out` to `pointerout` and `up` to `pointerup`: `up` runs `onClick` only after a
 * `down` on this button with no `out` in between.
 *
 * Called by: gamePanel.ts (panel keys and the back pill).
 * Tested by: src/presentation/ui/pressedClick.test.ts
 */
export interface PressedClick {
  down(): void;
  out(): void;
  up(): void;
}

export function pressedClick(onClick: () => void): PressedClick {
  let pressed = false;
  return {
    down: () => {
      pressed = true;
    },
    out: () => {
      pressed = false;
    },
    up: () => {
      if (!pressed) return;
      pressed = false;
      onClick();
    },
  };
}
