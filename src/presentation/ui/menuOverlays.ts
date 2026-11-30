/**
 * Force-close Kane menu overlays left open when the menu scene shuts down
 * (play, rematch, or ← Games while Stats / Lobby / Cosmetics / Account is open).
 * Closers must tear down keydown listeners and lobby/RTDB watches — not only remove DOM.
 */
import { hideAuthPanel } from './authPanel';

export const MENU_OVERLAY_ATTR = 'data-kane-menu-overlay';

const domClosers = new Set<() => void>();
let phaserCloser: (() => void) | null = null;

/** Mark a DOM overlay so leftover nodes can still be swept if a closer fails. */
export function markMenuOverlay(el: HTMLElement): void {
  el.setAttribute(MENU_OVERLAY_ATTR, '1');
}

/**
 * Register teardown for an open DOM menu overlay (stats / lobby / cosmetics).
 * Returns an unregister that cards call from their own destroy path.
 */
export function registerMenuOverlayCloser(close: () => void): () => void {
  domClosers.add(close);
  return () => {
    domClosers.delete(close);
  };
}

/**
 * Register how to tear down the open Phaser menu overlay (stats admin / dashboard).
 * Pass null when that overlay closes normally.
 */
export function setPhaserMenuOverlayCloser(close: (() => void) | null): void {
  phaserCloser = close;
}

/** Tear down every menu overlay still open. Safe to call when none are. */
export function forceCloseAllMenuOverlays(): void {
  const closers = [...domClosers];
  domClosers.clear();
  for (const close of closers) {
    try {
      close();
    } catch (error) {
      console.warn('[KANE] menu overlay closer failed', error);
    }
  }
  if (typeof document !== 'undefined') {
    for (const el of document.querySelectorAll(`[${MENU_OVERLAY_ATTR}]`)) {
      el.remove();
    }
  }
  const close = phaserCloser;
  phaserCloser = null;
  close?.();
  hideAuthPanel();
}
