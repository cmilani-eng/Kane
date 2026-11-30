import { describe, expect, it, vi } from 'vitest';
import { clearGameSearchParam } from './pickerUrl';

describe('clearGameSearchParam', () => {
  it('removes only the game query and keeps hash / other params', () => {
    const replace = vi.fn();
    const next = clearGameSearchParam('https://example.test/?game=kane&x=1#admin', replace);
    expect(next).toBe('/?x=1#admin');
    expect(replace).toHaveBeenCalledWith('/?x=1#admin');
  });

  it('no-ops when game is absent', () => {
    const replace = vi.fn();
    const next = clearGameSearchParam('https://example.test/?x=1', replace);
    expect(next).toBe('/?x=1');
    expect(replace).not.toHaveBeenCalled();
  });
});
