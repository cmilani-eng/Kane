import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forceCloseAllMenuOverlays,
  markMenuOverlay,
  MENU_OVERLAY_ATTR,
  setPhaserMenuOverlayCloser,
} from './menuOverlays';

vi.mock('./authPanel', () => ({
  hideAuthPanel: vi.fn(),
}));

import { hideAuthPanel } from './authPanel';

describe('menuOverlays', () => {
  afterEach(() => {
    setPhaserMenuOverlayCloser(null);
    vi.mocked(hideAuthPanel).mockClear();
  });

  it('marks an element for shutdown cleanup', () => {
    const el = { setAttribute: vi.fn() } as unknown as HTMLElement;
    markMenuOverlay(el);
    expect(el.setAttribute).toHaveBeenCalledWith(MENU_OVERLAY_ATTR, '1');
  });

  it('removes marked DOM overlays and runs the Phaser closer', () => {
    const remove = vi.fn();
    Object.defineProperty(globalThis, 'document', {
      value: {
        querySelectorAll: () => [{ remove }],
      },
      configurable: true,
    });
    const closer = vi.fn();
    setPhaserMenuOverlayCloser(closer);

    forceCloseAllMenuOverlays();

    expect(remove).toHaveBeenCalledOnce();
    expect(closer).toHaveBeenCalledOnce();
    expect(hideAuthPanel).toHaveBeenCalledOnce();
    // second call should not re-run the closer
    forceCloseAllMenuOverlays();
    expect(closer).toHaveBeenCalledOnce();
  });
});
