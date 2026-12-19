import { describe, expect, it, vi } from 'vitest';
import { pressedClick } from './pressedClick';

describe('pressedClick', () => {
  it('fires when the press and the release are both on the button', () => {
    const onClick = vi.fn();
    const click = pressedClick(onClick);
    click.down();
    click.up();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('ignores a release that follows a press somewhere else (a drag ending over the button)', () => {
    const onClick = vi.fn();
    const click = pressedClick(onClick);
    click.up();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('ignores a press that slid off the button before the release', () => {
    const onClick = vi.fn();
    const click = pressedClick(onClick);
    click.down();
    click.out();
    click.up();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('counts one click per press, not one per release', () => {
    const onClick = vi.fn();
    const click = pressedClick(onClick);
    click.down();
    click.up();
    click.up();
    click.down();
    click.up();
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('forgets a press that slid off, so a later stray release does not fire', () => {
    const onClick = vi.fn();
    const click = pressedClick(onClick);
    click.down();
    click.out();
    click.up();
    click.up();
    expect(onClick).not.toHaveBeenCalled();
  });
});
