/**
 * Horror Hub — what comes after the last story says it is over: the scene in the corridor, and then
 * the run for the real door with Static Man, the clown and the man from the house behind you. The
 * running itself is On the Run's: its three lanes, its crates and its barriers, without the loot.
 *
 * Called by: ./HorrorHubScene.ts, ./horrorCorridor.ts, ./horrorWorld.ts
 * Tested by: ./horrorChase.test.ts
 */
import { createRun, stepRun, type Run } from '../on-the-run/runRules';

/**
 * The scene, in s: the dark until the corridor lights up, the whisper, you turn round, they come
 * for you, and you run.
 */
export const CUT = { light: 3, whisper: 5.2, turn: 6.4, charge: 7.8, run: 9.8 } as const;
/** How many metres of the corridor one of On the Run's metres is: you are on foot, not in a getaway. */
export const METRE = 0.25;
/** How far it is to the door, in On the Run's metres, and how much of that at the end is clear. */
const LONG = 1600;
const CLEAR = 24;
/** Your last calm steps, in m/s. */
const STROLL = 1.3;
/** How far behind you they are, in m, when you first see them, and then with each number of lives left. */
const FIRST_SEEN = 13;
const BEHIND = [1, 2.9, 3.7, 4.8] as const;

export interface Chase {
  /** Seconds since the last story said it was over. */
  time: number;
  readonly run: Run;
  behind: number;
  outcome: 'running' | 'out' | 'caught';
}

export type ChaseEvent = Exclude<keyof typeof CUT, 'light'> | 'hit' | 'out' | 'caught';

/** `again` leaves out the scene. */
export const createChase = (again = false): Chase => ({ time: again ? CUT.run : 0, run: createRun('shop'), behind: again ? BEHIND[3] : FIRST_SEEN, outcome: 'running' });

export const inScene = (chase: Chase): boolean => chase.time < CUT.run;

/** On to the running. */
export function skipScene(chase: Chase): void {
  if (inScene(chase)) chase.time = CUT.run - 0.001;
}

/** The mirror, while you run: where it hangs on a screen this big, clear of the button and the meter in the corners. */
export const hasMirror = (chase: Chase): boolean => chase.outcome === 'running' && chase.time > CUT.run + 0.5;
export function mirrorAt(width: number, height: number): { x: number; y: number; w: number; h: number } {
  const w = Math.round(Math.max(190, Math.min(340, width * 0.32, height * 0.6)));
  return { x: Math.round((width - w) / 2), y: width < 600 ? 92 : 10, w, h: Math.round(w / 2.4) };
}

const STROLLED = (CUT.whisper - CUT.light) * STROLL;
/** Where the door is, and how far along the corridor you are, in m. */
export const DOOR_IN = STROLLED + LONG * METRE;
export const along = ({ time, run }: Chase): number => Math.max(0, Math.min(time, CUT.whisper) - CUT.light) * STROLL + run.dist * METRE;

export function stepChase(chase: Chase, dt: number, random: () => number = Math.random): ChaseEvent[] {
  const { run } = chase;
  if (chase.outcome !== 'running') return [];
  if (inScene(chase)) {
    const was = chase.time;
    chase.time += dt;
    const near = Math.max(0, Math.min(1, (chase.time - CUT.charge) / (CUT.run - CUT.charge)));
    chase.behind = FIRST_SEEN + (BEHIND[3] - FIRST_SEEN) * near;
    return (['whisper', 'turn', 'charge', 'run'] as const).filter((event) => was < CUT[event] && chase.time >= CUT[event]);
  }
  chase.time += dt;
  const events = stepRun(run, dt, random);
  run.items = run.items.filter(({ kind, z }) => (kind === 'crate' || kind === 'barrier') && run.dist + z < LONG - CLEAR);
  chase.behind += (BEHIND[run.lives as 0 | 1 | 2 | 3] - chase.behind) * Math.min(1, dt * 2.5);
  if (run.over) chase.outcome = 'caught';
  else if (run.dist >= LONG) chase.outcome = 'out';
  if (chase.outcome !== 'running') return [chase.outcome];
  return events.includes('hit') ? ['hit'] : [];
}
