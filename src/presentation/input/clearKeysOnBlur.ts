/**
 * Reset held keyboard keys when the game canvas loses focus (alt-tab, etc.).
 * Phaser leaves Key.isDown true until another key event; games that read isDown
 * every frame would keep moving.
 *
 * Used by: BlobEvolutionScene (and any scene that polls Key.isDown).
 */
import type Phaser from 'phaser';

type KeyLike = { reset(): void } | null | undefined;

/** Same string as Phaser.Core.Events.BLUR — kept literal so Node tests need no Phaser. */
export const GAME_BLUR_EVENT = 'blur';

/** Call Key.reset() on each provided key. */
export function resetHeldKeys(...keys: KeyLike[]): void {
  for (const key of keys) key?.reset();
}

/**
 * On game BLUR, reset the keys from `collectKeys` and run `extra`.
 * Returns an unsubscribe that removes the listener.
 */
export function bindClearKeysOnBlur(
  game: Phaser.Game,
  collectKeys: () => KeyLike[],
  extra?: () => void,
): () => void {
  const onBlur = (): void => {
    resetHeldKeys(...collectKeys());
    extra?.();
  };
  game.events.on(GAME_BLUR_EVENT, onBlur);
  return () => {
    game.events.off(GAME_BLUR_EVENT, onBlur);
  };
}
