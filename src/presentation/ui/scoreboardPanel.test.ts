import { describe, expect, it } from 'vitest';
import { keepFromPhaser } from './scoreboardPanel';

// Phaser listens for the mouse and touch on the whole window, and presses whatever game object
// is at that position. Without this, a press on the sheet started the game card under it.
describe('keepFromPhaser', () => {
  const stopped = (type: string) => {
    const sheet = new EventTarget();
    keepFromPhaser(sheet);
    const event = new Event(type, { bubbles: true });
    sheet.dispatchEvent(event);
    return event.cancelBubble;
  };

  it.each(['mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel', 'wheel'])(
    'stops %s at the sheet',
    (type) => {
      expect(stopped(type)).toBe(true);
    },
  );

  it('leaves other events alone', () => {
    expect(stopped('click')).toBe(false);
    expect(stopped('focusin')).toBe(false);
  });
});
