/**
 * What the player has to be able to read off the picture. Drawn on a stand-in canvas that notes
 * the words it is asked to write (zombieArt.testkit.ts).
 */
import { describe, expect, it } from 'vitest';
import { standInCanvas } from './zombieArt.testkit';
import { MAP_IDS, POWER_ICONS, SCOPE_RADIUS, drawFrame, type ZombieLabels } from './zombieArt';
import { seeded } from './zombieBot.testkit';
import { figureOf } from './zombieField';
import { drawZombie } from './zombieFigure';
import { KIND_IDS, type KindId, type ZombieType } from './zombieKinds';
import { POWER_IDS, createRun, shoot, stepRun, type PowerId, type Run } from './zombieRules';

const names = Object.fromEntries(KIND_IDS.map((id) => [id, `the ${id} one`])) as Record<KindId, string>;
const labels: ZombieLabels = {
  kind: names,
  power: Object.fromEntries(POWER_IDS.map((id) => [id, `power ${id}`])) as Record<PowerId, string>,
  weapon: { sniper: 'SNIPER', scatter: 'SCATTER', popper: 'POPPER', revolver: 'REVOLVER', cannon: 'CANNON', crossbow: 'CROSSBOW', soaker: 'SOAKER' },
  fx: { head: 'HEADSHOT!', bullseye: 'BULLSEYE!', miss: 'miss', clank: 'CLANK!', heal: 'heal', through: 'whoosh', special: 'SPECIAL!' },
  score: 'SCORE',
  fence: 'FENCE',
  reload: 'RELOAD',
  reloading: 'RELOADING',
  practice: 'PRACTICE',
  wave: (n) => `WAVE ${n}`,
  zombiesLeft: (n) => `left ${n}`,
  newKind: (name) => `New: ${name}`,
  cleared: (bonus) => `cleared +${bonus}`,
  hits: (hits, shots, percent) => `hits ${hits}/${shots} ${percent}%`,
  streak: (now, best) => `streak ${now}/${best}`,
};

const STEP = 1 / 60;
const rng = seeded(4);

function wordsOf(run: Run, aim: { x: number; y: number } | null = null, scope = true): string[] {
  const { ctx, noted } = standInCanvas();
  drawFrame(ctx, run, { labels, aim, scope });
  return noted.words;
}

function pass(run: Run, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) stepRun(run, STEP, rng);
}

describe('a wave on the picture', () => {
  it('opens with the wave number and the name of the zombie it brings in', () => {
    const run = createRun('waves', seeded(1));
    pass(run, 0.5);
    const words = wordsOf(run);
    expect(words).toContain('WAVE 1');
    expect(words).toContain(`New: ${names.green}`);
  });

  it('draws the same run on every map', () => {
    const run = createRun('waves', seeded(1));
    pass(run, 0.5);
    for (const map of MAP_IDS) {
      const { ctx, noted } = standInCanvas();
      drawFrame(ctx, run, { labels, aim: null, scope: false, map });
      expect(noted.words).toContain('WAVE 1');
    }
  });

  it('shows the score, the fence and how many zombies are left', () => {
    const run = createRun('waves', seeded(1));
    pass(run, 4);
    run.score = 120;
    run.fence = 64.2;
    const words = wordsOf(run);
    expect(words).toContain('SCORE 120');
    expect(words).toContain('FENCE 65');
    expect(words).toContain(`left ${run.queue.length + run.zombies.length}`);
    expect(words).not.toContain(`New: ${names.green}`);
  });

  it('says so when the wave is cleared', () => {
    const run = createRun('waves', seeded(1));
    run.queue = [];
    pass(run, 0.5);
    expect(wordsOf(run)).toContain('cleared +50');
  });

  it('says RELOADING while the magazine goes in', () => {
    const run = createRun('waves', seeded(1));
    expect(wordsOf(run)).not.toContain('RELOADING');
    run.reload = 0.8;
    expect(wordsOf(run)).toContain('RELOADING');
  });

  it('calls out a headshot, and names a power-up when it is taken and while it lasts', () => {
    const run = createRun('waves', seeded(1));
    pass(run, 4);
    const zombie = run.zombies[0];
    const figure = figureOf(zombie.type, zombie.x, zombie.d);
    shoot(run, figure.headX, figure.headY, rng);
    expect(wordsOf(run)).toContain('HEADSHOT!');

    run.balloons.push({ id: 999, power: 'freeze', x: 300, y: 100, vx: 0, vy: 0 });
    run.bolt = 0;
    shoot(run, 300, 100, rng);
    const taken = wordsOf(run).filter((word) => word === `${POWER_ICONS.freeze} power freeze`);
    // Once floating up from the balloon, once on the timer along the bottom.
    expect(taken).toHaveLength(2);
    pass(run, 2);
    expect(wordsOf(run).filter((word) => word === `${POWER_ICONS.freeze} power freeze`)).toHaveLength(1);
  });

  it('shows the icon of the power-up each balloon carries', () => {
    const run = createRun('waves', seeded(1));
    for (const power of POWER_IDS) {
      run.balloons = [{ id: 1, power, x: 300, y: 100, vx: 0, vy: 0 }];
      expect(wordsOf(run)).toContain(POWER_ICONS[power]);
    }
  });
});

describe('the scope', () => {
  const circlesOf = (aim: { x: number; y: number } | null, scope: boolean): { ring: number; clips: number } => {
    const { ctx, noted } = standInCanvas();
    drawFrame(ctx, createRun('waves', seeded(1)), { labels, aim, scope });
    return { ring: noted.circles.filter((radius) => radius === SCOPE_RADIUS).length, clips: noted.clips };
  };

  it('is drawn round the aim point for a mouse', () => {
    expect(circlesOf({ x: 400, y: 300 }, true)).toEqual({ ring: 2, clips: 1 });
  });

  it('is left out with no pointer to follow, or for a finger', () => {
    expect(circlesOf(null, true)).toEqual({ ring: 0, clips: 0 });
    expect(circlesOf({ x: 400, y: 300 }, false)).toEqual({ ring: 0, clips: 0 });
  });
});

describe('the practice range on the picture', () => {
  it('shows hits, accuracy and the streak instead of a wave and a fence', () => {
    const run = createRun('practice', seeded(2), ['green']);
    run.shots = 4;
    run.hits = 3;
    run.streak = 2;
    run.bestStreak = 3;
    const words = wordsOf(run);
    expect(words).toEqual(expect.arrayContaining(['PRACTICE', 'hits 3/4 75%', 'streak 2/3']));
    expect(words.some((word) => word.startsWith('FENCE') || word.startsWith('WAVE'))).toBe(false);
  });
});

describe('every zombie', () => {
  const types: ZombieType[] = [...KIND_IDS, 'mini'];

  it.each(types)('%s can be drawn walking, hurt, still and as a dark shape', (type) => {
    const { ctx } = standInCanvas();
    for (const look of [{}, { hurt: true }, { still: true }, { silhouette: '#000000' }, { helmet: 1 }, { helmet: 0 }, { raging: true }]) {
      expect(() => drawZombie(ctx, type, { time: 1.3, seed: 2, ...look })).not.toThrow();
    }
  });

  it('fills the field in a late wave without trouble, frozen and shaken included', () => {
    const run = createRun('waves', seeded(6));
    run.wave = 12;
    run.queue = KIND_IDS.map((type, index) => ({ at: 0, type, x: -0.8 + index * 0.14 }));
    pass(run, 6);
    run.powers.freeze = 2;
    run.shake = 0.2;
    expect(run.zombies.length).toBeGreaterThanOrEqual(KIND_IDS.length);
    expect(() => wordsOf(run, { x: 480, y: 300 })).not.toThrow();
  });
});
