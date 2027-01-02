import { describe, expect, it } from 'vitest';
import { createDash, DASHES, HALF, stepDash, type Dash, type DashKind } from './escapeDash';

const KINDS = Object.keys(DASHES) as DashKind[];
const DT = 1 / 60;
const dice = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Steers to the place in the next rows that is furthest from anything, as a player who looks ahead would. */
function careful(dash: Dash): number {
  const next = dash.blocks.filter(({ s }) => s > dash.s - 1.6).slice(0, 4);
  const row = next.filter(({ s }) => s === next[0]?.s);
  let best = dash.x;
  let most = -Infinity;
  const time = ((row[0]?.s ?? Infinity) - dash.s - 1.5) / (DASHES[dash.kind].speed * 1.3);
  for (let x = -5; x <= 5; x += 0.5) {
    // Nobody cuts across something's nose when there is no time left to get past it.
    const across = row.some((block) => (block.x - dash.x) * (block.x - x) < 0);
    if (across && Math.abs(x - dash.x) / 8.5 > time) continue;
    const room = Math.min(3, ...row.map((block) => Math.abs(block.x - x))) - Math.abs(x - dash.x) * 0.05;
    if (room > most) [best, most] = [x, room];
  }
  return Math.abs(best - dash.x) < 0.1 ? 0 : Math.sign(best - dash.x);
}

describe('the dashes', () => {
  it.each(KINDS)('%s can be won by steering well, whatever comes', (kind) => {
    for (let seed = 1; seed <= 40; seed++) {
      const dash = createDash(kind, dice(seed * 7919));
      for (let i = 0; i < 60 * 120 && !dash.outcome; i++) stepDash(dash, DT, careful(dash));
      expect(dash.outcome, `${kind} ${seed}`).toBe('won');
      expect(dash.time).toBeGreaterThan(20);
      expect(dash.time).toBeLessThan(60);
    }
  });

  it.each(KINDS)('%s is lost by doing nothing', (kind) => {
    let lost = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const dash = createDash(kind, dice(seed * 104729));
      for (let i = 0; i < 60 * 120 && !dash.outcome; i++) stepDash(dash, DT, 0);
      if (dash.outcome === 'lost') lost++;
    }
    expect(lost).toBeGreaterThan(15);
  });

  it('keeps you on the way, and a bump costs one heart, not three', () => {
    const dash = createDash('drive', dice(5));
    for (let i = 0; i < 300; i++) stepDash(dash, DT, 9);
    expect(dash.x).toBe(HALF);
    const wall: Dash = { ...createDash('run', dice(5)), blocks: [{ s: 2, x: 0, r: 0.95, look: 0, hunts: false }] };
    let bumps = 0;
    for (let i = 0; i < 120; i++) bumps += stepDash(wall, DT, 0) ? 1 : 0;
    expect([bumps, wall.hearts]).toEqual([1, 2]);
  });
});
