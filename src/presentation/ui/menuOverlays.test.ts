import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forceCloseAllMenuOverlays,
  markMenuOverlay,
  MENU_OVERLAY_ATTR,
  registerMenuOverlayCloser,
  setPhaserMenuOverlayCloser,
} from './menuOverlays';

vi.mock('./authPanel', () => ({
  hideAuthPanel: vi.fn(),
}));

import { hideAuthPanel } from './authPanel';

describe('menuOverlays', () => {
  afterEach(() => {
    setPhaserMenuOverlayCloser(null);
    forceCloseAllMenuOverlays();
    vi.mocked(hideAuthPanel).mockClear();
  });

  it('marks an element for leftover sweep', () => {
    const el = { setAttribute: vi.fn() } as unknown as HTMLElement;
    markMenuOverlay(el);
    expect(el.setAttribute).toHaveBeenCalledWith(MENU_OVERLAY_ATTR, '1');
  });

  it('runs registered DOM closers and the Phaser closer', () => {
    Object.defineProperty(globalThis, 'document', {
      value: { querySelectorAll: () => [] },
      configurable: true,
    });
    const domClose = vi.fn();
    const unregister = registerMenuOverlayCloser(domClose);
    const phaserClose = vi.fn();
    setPhaserMenuOverlayCloser(phaserClose);

    forceCloseAllMenuOverlays();

    expect(domClose).toHaveBeenCalledOnce();
    expect(phaserClose).toHaveBeenCalledOnce();
    expect(hideAuthPanel).toHaveBeenCalledOnce();

    unregister();
    forceCloseAllMenuOverlays();
    expect(domClose).toHaveBeenCalledOnce();
  });
});
