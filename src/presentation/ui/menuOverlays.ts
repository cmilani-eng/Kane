/**
 * Force-close Kane menu overlays left open when the menu scene shuts down
 * (play, rematch, or ← Games while Stats / Lobby / Cosmetics / Account is open).
 */
import { hideAuthPanel } from './authPanel';

export const MENU_OVERLAY_ATTR = 'data-kane-menu-overlay';

let phaserCloser: (() => void) | null = null;

/** Mark a DOM overlay so shutdown can remove it. */
export function markMenuOverlay(el: HTMLElement): void {
  el.setAttribute(MENU_OVERLAY_ATTR, '1');
}

/**
 * Register how to tear down the open Phaser menu overlay (stats admin / dashboard).
 * Pass null when that overlay closes normally.
 */
export function setPhaserMenuOverlayCloser(close: (() => void) | null): void {
  phaserCloser = close;
}

/** Remove every menu overlay still on the page. Safe to call when none are open. */
export function forceCloseAllMenuOverlays(): void {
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
