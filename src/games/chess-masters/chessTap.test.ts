/** A piece dragged and dropped over a button must not press it. */
import { describe, expect, it } from 'vitest';
import { createTapGuard } from './chessTap';

describe('tap guard', () => {
  it('ignores a release when the press began somewhere else, such as a dragged piece', () => {
    const guard = createTapGuard();
    expect(guard.up('flip')).toBe(false);
  });

  it('counts a press and release on the same key, once', () => {
    const guard = createTapGuard();
    guard.down('flip');
    expect(guard.up('flip')).toBe(true);
    expect(guard.up('flip')).toBe(false);
  });

  it('does not count a press that ends on another key', () => {
    const guard = createTapGuard();
    guard.down('help');
    expect(guard.up('flip')).toBe(false);
    expect(guard.up('help')).toBe(false);
  });

  it('drops the press when the pointer slides off the key', () => {
    const guard = createTapGuard();
    guard.down('menu');
    guard.out('menu');
    expect(guard.up('menu')).toBe(false);
  });

  it('is not disturbed by leaving a different key', () => {
    const guard = createTapGuard();
    guard.down('menu');
    guard.out('flip');
    expect(guard.up('menu')).toBe(true);
  });
});
