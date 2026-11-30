import { describe, expect, it, vi } from 'vitest';
import { bindClearKeysOnBlur, GAME_BLUR_EVENT, resetHeldKeys } from './clearKeysOnBlur';

describe('resetHeldKeys', () => {
  it('resets every provided key and ignores holes', () => {
    const a = { reset: vi.fn() };
    const b = { reset: vi.fn() };
    resetHeldKeys(a, null, undefined, b);
    expect(a.reset).toHaveBeenCalledOnce();
    expect(b.reset).toHaveBeenCalledOnce();
  });
});

describe('bindClearKeysOnBlur', () => {
  it('wires BLUR and unsubscribes', () => {
    const on = vi.fn();
    const off = vi.fn();
    const game = { events: { on, off } } as unknown as Phaser.Game;
    const key = { reset: vi.fn() };
    const extra = vi.fn();
    const unbind = bindClearKeysOnBlur(game, () => [key], extra);
    expect(on).toHaveBeenCalledWith(GAME_BLUR_EVENT, expect.any(Function));
    const handler = on.mock.calls[0]![1] as () => void;
    handler();
    expect(key.reset).toHaveBeenCalledOnce();
    expect(extra).toHaveBeenCalledOnce();
    unbind();
    expect(off).toHaveBeenCalledWith(GAME_BLUR_EVENT, handler);
  });
});
