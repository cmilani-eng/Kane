/**
 * Zombie Run — a stand-in player for the balance tests. It aims at whichever zombie is nearest
 * the fence, takes `aimTime` seconds over each shot and lands a headshot `headRate` of the time
 * (otherwise it hits the body). It takes a balloon when one is up.
 */
import { figureOf } from './zombieField';
import { createRun, isFaded, liftOf, shoot, stepRun, type Run } from './zombieRules';

export interface Bot {
  /** Seconds the player needs to line up each shot. */
  readonly aimTime: number;
  readonly headRate: number;
  /** Share of shots that miss everything. */
  readonly missRate: number;
  readonly takesBalloons: boolean;
}

/** A small seeded generator (mulberry32), so a test run can be replayed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEP = 1 / 60;

/** Play waves until the fence falls or `maxWave` is cleared. Returns the run as it ended. */
export function playWaves(bot: Bot, seed: number, maxWave: number): Run {
  const rng = seeded(seed);
  const run = createRun('waves', rng);
  let aim = bot.aimTime;
  for (let i = 0; i < 60 * 60 * 30 && !run.over && run.wave <= maxWave; i++) {
    stepRun(run, STEP, rng);
    aim -= STEP;
    if (aim > 0 || run.bolt > 0 || run.reload > 0) continue;
    const balloon = bot.takesBalloons ? run.balloons[0] : undefined;
    const zombie = [...run.zombies].filter((z) => !isFaded(z)).sort((a, b) => a.d - b.d)[0];
    if (!balloon && !zombie) continue;
    aim = bot.aimTime;
    if (rng() < bot.missRate) {
      shoot(run, 5, 5, rng);
    } else if (balloon) {
      shoot(run, balloon.x, balloon.y, rng);
    } else if (zombie) {
      const figure = figureOf(zombie.type, zombie.x, zombie.d, liftOf(zombie));
      if (rng() < bot.headRate) shoot(run, figure.headX, figure.headY, rng);
      else shoot(run, figure.headX, figure.bottom - 4, rng);
    }
  }
  return run;
}
