import { describe, expect, it } from 'vitest';
import type { ScoreboardState } from '../../scoreboard/scoreboard';
import { readTotals } from '../../scoreboard/scoreboardRules';
import { keepFromPhaser } from './hubSheet';
import { createRefresh } from './scoreboardPanel';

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

describe('createRefresh', () => {
  const ready = (visitors: number): ScoreboardState => ({ kind: 'ready', totals: readTotals({ visitors }), testData: false });
  const error: ScoreboardState = { kind: 'error' };

  /** A sheet whose answers arrive only when the test gives them. */
  function sheet() {
    const waiting: ((state: ScoreboardState) => void)[] = [];
    const shown: string[] = [];
    const refresh = createRefresh(
      () => new Promise((resolve) => void waiting.push(resolve)),
      (state) => shown.push(state.kind === 'ready' ? `ready ${state.totals.visitors}` : state.kind),
    );
    const answer = async (state: ScoreboardState) => {
      waiting.shift()?.(state);
      await new Promise((resolve) => setTimeout(resolve));
    };
    return { refresh, answer, shown, waiting };
  }

  it('waits for a slow answer instead of asking again, which used to leave the sheet loading for ever', async () => {
    const { refresh, answer, shown, waiting } = sheet();
    void refresh('full');
    void refresh('silent');
    void refresh('silent');
    expect(waiting).toHaveLength(1);
    await answer(ready(14));
    expect(shown).toEqual(['loading', 'ready 14']);
    void refresh('silent');
    await answer(ready(15));
    expect(shown.at(-1)).toBe('ready 15');
  });

  it('keeps the numbers when a later poll fails, and picks up again after it', async () => {
    const { refresh, answer, shown } = sheet();
    void refresh('full');
    await answer(ready(14));
    void refresh('silent');
    await answer(error);
    expect(shown).toEqual(['loading', 'ready 14']);
    void refresh('silent');
    await answer(ready(15));
    expect(shown).toEqual(['loading', 'ready 14', 'ready 15']);
  });

  it('shows the error once, so its button is not replaced under the player while polls keep failing', async () => {
    const { refresh, answer, shown } = sheet();
    void refresh('full');
    await answer(error);
    void refresh('silent');
    await answer(error);
    expect(shown).toEqual(['loading', 'error']);
  });

  it('asks again at once when the player presses Try again, and drops the older answer', async () => {
    const { refresh, answer, shown } = sheet();
    void refresh('full');
    await answer(error);
    void refresh('silent');
    void refresh('full');
    await answer(ready(1));
    expect(shown).toEqual(['loading', 'error', 'loading']);
    await answer(ready(14));
    expect(shown.at(-1)).toBe('ready 14');
  });
});
