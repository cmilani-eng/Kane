import { describe, expect, it } from 'vitest';
import { seeded } from './zombieBot.testkit';
import { VIEW_W, figureOf } from './zombieField';
import { KINDS, type ZombieType } from './zombieKinds';
import {
  BITE_EVERY,
  BODY_DAMAGE,
  BOLT_TIME,
  CALL_EVERY,
  CLEAR_SECONDS,
  FENCE_MAX,
  HAMMER_DAMAGE,
  HEAD_DAMAGE,
  MAG_SIZE,
  POWER_SECONDS,
  RELOAD_TIME,
  REPAIR_AMOUNT,
  SHOVE_BACK,
  LUCKY_PACE,
  THORN_DAMAGE,
  TREASURE_POINTS,
  SLOW_PACE,
  WAVE_REPAIR,
  WEAPONS,
  ZAP_DAMAGE,
  createRun,
  isFaded,
  liftOf,
  reload,
  shoot,
  stepRun,
  switchWeapon,
  waveBonus,
  type PowerId,
  type Run,
  type Zombie,
} from './zombieRules';

const STEP = 1 / 60;
const rng = seeded(11);

/** A run with nothing on the field and nothing on its way: the test puts in what it needs. */
function emptyRun(): Run {
  const run = createRun('waves', seeded(1));
  // One zombie that never comes, so the empty field is not a cleared wave.
  run.queue = [{ at: 1e9, type: 'green', x: 0 }];
  run.zombies = [];
  run.stage = 'fight';
  run.balloonIn = 1e9;
  return run;
}

function place(run: Run, type: ZombieType, x = 0, d = 0.5): Zombie {
  const build = type === 'mini' ? { hp: 50, trick: 'none' } : KINDS[type];
  const zombie: Zombie = {
    id: run.nextId++,
    type,
    cardboard: false,
    x,
    lane: x,
    d,
    hp: build.hp,
    maxHp: build.hp,
    age: 0,
    haste: 1,
    helmet: build.trick === 'helmet' ? 2 : 0,
    biteIn: 0.6,
    hurt: 0,
    healIn: 2.5,
  };
  run.zombies.push(zombie);
  return zombie;
}

const pass = (run: Run, seconds: number): string[] => {
  const events: string[] = [];
  for (let t = 0; t < seconds - 1e-9; t += STEP) events.push(...stepRun(run, STEP, rng));
  return events;
};

const headOf = (zombie: Zombie): [number, number] => {
  const figure = figureOf(zombie.type, zombie.x, zombie.d);
  return [figure.headX, figure.headY];
};
const bodyOf = (zombie: Zombie): [number, number] => {
  const figure = figureOf(zombie.type, zombie.x, zombie.d);
  return [figure.headX, figure.bottom - 4];
};

/** Wait until the rifle can fire again (a step over, so rounding never leaves the bolt a hair short). */
function ready(run: Run): void {
  pass(run, Math.max(run.bolt, run.reload) + STEP);
}

/** Fire at a point, or at where a zombie's head or feet are once the rifle is ready. */
function fire(run: Run, at: [number, number] | (() => [number, number])): string[] {
  ready(run);
  const [x, y] = typeof at === 'function' ? at() : at;
  return shoot(run, x, y, rng);
}

function givePower(run: Run, power: PowerId): void {
  run.balloons.push({ id: run.nextId++, power, x: 100, y: 100, vx: 0, vy: 0 });
  run.bolt = 0;
  run.reload = 0;
  shoot(run, 100, 100, rng);
  run.bolt = 0;
}

describe('the rifle', () => {
  it('needs its bolt worked between shots', () => {
    const run = emptyRun();
    expect(shoot(run, 5, 5, rng)).toContain('shot');
    expect(shoot(run, 5, 5, rng)).toEqual([]);
    pass(run, BOLT_TIME + STEP);
    expect(shoot(run, 5, 5, rng)).toContain('shot');
    expect(run.shots).toBe(2);
  });

  it('reloads by itself after the last round, and cannot fire meanwhile', () => {
    const run = emptyRun();
    for (let i = 0; i < MAG_SIZE; i++) fire(run, [5, 5]);
    expect(run.ammo).toBe(0);
    expect(run.reload).toBe(RELOAD_TIME);
    pass(run, RELOAD_TIME / 2);
    expect(shoot(run, 5, 5, rng)).toEqual([]);
    expect(pass(run, RELOAD_TIME / 2 + STEP)).toContain('reloaded');
    expect(run.ammo).toBe(MAG_SIZE);
  });

  it('can be reloaded early, but not when full', () => {
    const run = emptyRun();
    expect(reload(run)).toEqual([]);
    fire(run, [5, 5]);
    expect(reload(run)).toEqual(['reload']);
    expect(reload(run)).toEqual([]);
  });

  it('counts a miss, and a miss ends the streak', () => {
    const run = emptyRun();
    const zombie = place(run, 'orange');
    fire(run, () => bodyOf(zombie));
    fire(run, () => bodyOf(zombie));
    expect(run.streak).toBe(2);
    expect(fire(run, [5, 5])).toContain('miss');
    expect(run).toMatchObject({ streak: 0, bestStreak: 2, shots: 3, hits: 2 });
  });
  it('swaps to another weapon empty, so a swap costs a reload and never a free magazine', () => {
    const run = emptyRun();
    expect(switchWeapon(run, 'sniper')).toEqual([]);
    expect(switchWeapon(run, 'popper')).toEqual(['reload']);
    expect(shoot(run, 5, 5, rng)).toEqual([]);
    pass(run, WEAPONS.popper.reload + STEP);
    expect(run.ammo).toBe(WEAPONS.popper.mag);
  });

  it('has a scatter gun that hurts the whole clump, and a popper that fires small rounds fast', () => {
    const run = emptyRun();
    const front = place(run, 'orange', 0, 0.3);
    const beside = place(run, 'orange', 0.12, 0.3);
    const far = place(run, 'orange', -0.8, 0.9);
    switchWeapon(run, 'scatter');
    fire(run, () => bodyOf(front));
    expect(front.hp).toBe(front.maxHp - WEAPONS.scatter.body * 2);
    expect(beside.hp).toBe(beside.maxHp - WEAPONS.scatter.body);
    expect(far.hp).toBe(far.maxHp);

    switchWeapon(run, 'popper');
    fire(run, () => bodyOf(far));
    expect(far.hp).toBe(far.maxHp - WEAPONS.popper.body);
    expect(run.bolt).toBe(WEAPONS.popper.bolt);
  });

  it('has a revolver that forgives a body shot, and a one-round cannon with the widest blast', () => {
    const run = emptyRun();
    const front = place(run, 'orange', 0, 0.3);
    const beside = place(run, 'orange', 0.12, 0.3);
    switchWeapon(run, 'revolver');
    fire(run, () => bodyOf(front));
    expect(front.hp).toBe(front.maxHp - WEAPONS.revolver.body);
    expect(WEAPONS.revolver.body).toBeGreaterThan(BODY_DAMAGE);
    expect(WEAPONS.revolver.head).toBeLessThan(HEAD_DAMAGE);

    front.hp = front.maxHp;
    switchWeapon(run, 'cannon');
    fire(run, () => bodyOf(front));
    expect(front.hp).toBe(front.maxHp - WEAPONS.cannon.body * 2);
    expect(beside.hp).toBe(beside.maxHp - WEAPONS.cannon.body);
    // One round, so every shot is followed by a reload.
    expect(run.reload).toBe(WEAPONS.cannon.reload);
    expect(WEAPONS.cannon.spread).toBeGreaterThan(WEAPONS.scatter.spread);
  });

  it('has a one-bolt crossbow with the hardest head shot, and a soaker whose small rounds splash', () => {
    const run = emptyRun();
    const front = place(run, 'orange', 0, 0.3);
    switchWeapon(run, 'crossbow');
    expect(fire(run, () => headOf(front))).toContain('head');
    expect(front.hp).toBe(front.maxHp - WEAPONS.crossbow.head);
    expect(run.reload).toBe(WEAPONS.crossbow.reload);
    for (const weapon of Object.values(WEAPONS)) expect(WEAPONS.crossbow.head).toBeGreaterThanOrEqual(weapon.head);
    expect(WEAPONS.crossbow.reload).toBeLessThan(RELOAD_TIME);

    front.hp = front.maxHp;
    switchWeapon(run, 'soaker');
    fire(run, () => bodyOf(front));
    // The round itself, and its splash.
    expect(front.hp).toBe(front.maxHp - WEAPONS.soaker.body * 2);
    expect(WEAPONS.soaker.spread).toBeLessThan(WEAPONS.scatter.spread);
    expect(WEAPONS.soaker.mag).toBeGreaterThan(MAG_SIZE);
  });
});

describe('shooting zombies', () => {
  it('pops a green zombie with one headshot or two body shots', () => {
    const run = emptyRun();
    const first = place(run, 'green', -0.5);
    expect(fire(run, () => headOf(first))).toEqual(expect.arrayContaining(['head', 'pop']));
    const second = place(run, 'green', 0.5);
    expect(fire(run, () => bodyOf(second))).not.toContain('pop');
    expect(second.hp).toBe(KINDS.green.hp - BODY_DAMAGE);
    expect(fire(run, () => bodyOf(second))).toContain('pop');
    expect(run.zombies).toHaveLength(0);
    expect(run.popped.green).toBe(2);
    expect(HEAD_DAMAGE).toBe(BODY_DAMAGE * 3);
  });

  it('scores more for a headshot pop', () => {
    const byHead = emptyRun();
    fire(byHead, () => headOf(place(byHead, 'blue')));
    const byBody = emptyRun();
    fire(byBody, () => bodyOf(place(byBody, 'blue')));
    expect(byBody.score).toBe(KINDS.blue.points);
    expect(byHead.score).toBeGreaterThan(byBody.score);
  });

  it('strikes the zombie in front when two overlap', () => {
    const run = emptyRun();
    const back = place(run, 'orange', 0, 0.32);
    const front = place(run, 'orange', 0, 0.3);
    fire(run, () => bodyOf(front));
    expect(front.hp).toBeLessThan(front.maxHp);
    expect(back.hp).toBe(back.maxHp);
  });

  it('goes straight through a Phantom while it is see-through', () => {
    const run = emptyRun();
    const phantom = place(run, 'purple');
    phantom.age = 2.5;
    expect(isFaded(phantom)).toBe(true);
    expect(fire(run, () => headOf(phantom))).toContain('miss');
    expect(phantom.hp).toBe(phantom.maxHp);
    phantom.age = 0.5;
    expect(fire(run, () => headOf(phantom))).toContain('pop');
  });

  it('never leaves a Phantom see-through at the fence, where it bites', () => {
    const run = emptyRun();
    const phantom = place(run, 'purple', 0, 0.02);
    phantom.age = 2.5;
    expect(isFaded(phantom)).toBe(false);
  });

  it('needs two headshots to knock a bucket off, though body shots still count', () => {
    const run = emptyRun();
    const bucket = place(run, 'grey');
    expect(fire(run, () => headOf(bucket))).toContain('clank');
    expect(fire(run, () => headOf(bucket))).toContain('clank');
    expect(bucket).toMatchObject({ hp: KINDS.grey.hp, helmet: 0 });
    fire(run, () => bodyOf(bucket));
    expect(bucket.hp).toBe(KINDS.grey.hp - BODY_DAMAGE);
    expect(fire(run, () => headOf(bucket))).toContain('pop');
  });

  it('makes a Rager faster with every hit', () => {
    const run = emptyRun();
    const rager = place(run, 'red');
    fire(run, () => bodyOf(rager));
    expect(rager.haste).toBeGreaterThan(1);
    const after = rager.haste;
    fire(run, () => bodyOf(rager));
    expect(rager.haste).toBeGreaterThan(after);
  });

  it('splits a Splitter into two minis, which count for the Splitter in the index', () => {
    const run = emptyRun();
    const splitter = place(run, 'pink');
    fire(run, () => headOf(splitter));
    expect(run.zombies.map((zombie) => zombie.type)).toEqual(['mini', 'mini']);
    expect(run.zombies[0].x).not.toBe(run.zombies[1].x);
    fire(run, () => bodyOf(run.zombies[0]));
    expect(run.popped.pink).toBe(2);
  });

  it('has a Looter drop a power-up balloon', () => {
    const run = emptyRun();
    fire(run, () => headOf(place(run, 'gold')));
    expect(run.balloons).toHaveLength(1);
  });

  it('lets a Medic patch the others up, but never above full health', () => {
    const run = emptyRun();
    const brute = place(run, 'orange', -0.5, 0.9);
    place(run, 'teal', 0.5, 0.9);
    brute.hp = brute.maxHp - 30;
    pass(run, 2.6);
    expect(brute.hp).toBe(brute.maxHp);
  });

  it('sways a Zigzag from side to side while the others walk straight', () => {
    const run = emptyRun();
    const zigzag = place(run, 'yellow', 0, 0.9);
    const walker = place(run, 'green', 0.3, 0.9);
    const xs = new Set<number>();
    for (let i = 0; i < 6; i++) {
      pass(run, 0.4);
      xs.add(Math.round(zigzag.x * 100));
    }
    expect(xs.size).toBeGreaterThan(3);
    expect(walker.x).toBe(0.3);
  });
  it('lets a Hopper wait, then leap', () => {
    const run = emptyRun();
    const hopper = place(run, 'white', 0, 0.9);
    pass(run, 0.5);
    const leapt = 0.9 - hopper.d;
    pass(run, 0.5);
    const crept = 0.9 - leapt - hopper.d;
    expect(leapt).toBeGreaterThan(crept * 5);
  });

  it('lifts a Hopper off the ground in mid-leap, and its hit marks go up with it', () => {
    const run = emptyRun();
    const hopper = place(run, 'white', 0, 0.5);
    pass(run, 0.25);
    expect(liftOf(hopper)).toBeGreaterThan(30);
    const inAir = figureOf('white', hopper.x, hopper.d, liftOf(hopper));
    expect(shoot(run, inAir.headX, inAir.headY, rng)).toContain('head');

    const next = place(run, 'white', 0, 0.5);
    pass(run, 1);
    expect(liftOf(next)).toBe(0);
  });

  it('pops a Stinker in a cloud that hurts the zombies beside it, not the far ones', () => {
    const run = emptyRun();
    place(run, 'green', 0.1, 0.3);
    const far = place(run, 'green', -0.8, 0.9);
    const stinker = place(run, 'brown', 0, 0.3);
    fire(run, () => headOf(stinker));
    expect(run.zombies).toEqual([far]);
    expect(far.hp).toBe(far.maxHp);
  });

  it('has a Dodger jump aside when a hit does not pop it', () => {
    const run = emptyRun();
    const dodger = place(run, 'navy', 0.2);
    fire(run, () => bodyOf(dodger));
    expect(dodger.x).toBeCloseTo(-0.15);
  });

  it('has a Caller bring green zombies onto the field', () => {
    const run = emptyRun();
    place(run, 'magenta', 0, 0.9);
    pass(run, 2.6 + CALL_EVERY);
    expect(run.zombies.filter((zombie) => zombie.type === 'green')).toHaveLength(2);
  });
});

describe('the fence', () => {
  it('is bitten only by zombies that have reached it', () => {
    const run = emptyRun();
    place(run, 'green', 0, 0.5);
    pass(run, 2);
    expect(run.fence).toBe(FENCE_MAX);
    const biter = place(run, 'green', 0.4, 0);
    expect(pass(run, 0.7)).toContain('bite');
    expect(run.fence).toBe(FENCE_MAX - KINDS.green.bite);
    pass(run, BITE_EVERY);
    expect(run.fence).toBe(FENCE_MAX - 2 * KINDS.green.bite);
    expect(biter.d).toBe(0);
  });

  it('ends the run when it falls, and nothing happens after that', () => {
    const run = emptyRun();
    run.fence = 3;
    const zombie = place(run, 'orange', 0, 0);
    expect(pass(run, 1)).toContain('over');
    expect(run).toMatchObject({ over: true, stage: 'over', fence: 0 });
    expect(stepRun(run, STEP, rng)).toEqual([]);
    expect(shoot(run, ...headOf(zombie), rng)).toEqual([]);
  });
});

describe('waves in a run', () => {
  it('start at wave 1 with green zombies and meet each kind as it arrives', () => {
    const run = createRun('waves', seeded(3));
    expect(run).toMatchObject({ wave: 1, stage: 'intro', newKind: 'green' });
    pass(run, 1.2);
    expect(run.zombies.map((zombie) => zombie.type)).toEqual(['green']);
    expect(run.seen).toEqual(['green']);
  });

  it('clear when every zombie is popped: a bonus, a mended fence, then the next wave with a new kind', () => {
    const run = createRun('waves', seeded(3));
    run.fence = 50;
    run.queue = [];
    expect(pass(run, 0.1)).toContain('clear');
    expect(run).toMatchObject({ stage: 'clear', score: waveBonus(1), fence: 50 + WAVE_REPAIR });
    expect(pass(run, CLEAR_SECONDS + 0.1)).toContain('wave');
    expect(run).toMatchObject({ wave: 2, stage: 'intro', newKind: 'blue' });
    expect(run.queue.some((spawn) => spawn.type === 'blue')).toBe(true);
  });
});

describe('power-ups', () => {
  it('drift across the sky and are taken by shooting them', () => {
    const run = emptyRun();
    run.balloonIn = 0.1;
    pass(run, 1.5);
    expect(run.balloons).toHaveLength(1);
    const balloon = run.balloons[0];
    expect(fire(run, [balloon.x, balloon.y])).toContain('power');
    expect(run.balloons).toHaveLength(0);
    expect(run.hits).toBe(1);
  });

  it('leave the picture if nobody shoots them', () => {
    const run = emptyRun();
    run.balloonIn = 0.1;
    pass(run, (VIEW_W + 100) / 48 + 1);
    expect(run.balloons.filter((balloon) => balloon.x < -40 || balloon.x > VIEW_W + 40)).toHaveLength(0);
  });

  it('Rapid Fire shoots fast and needs no reloading', () => {
    const run = emptyRun();
    givePower(run, 'rapid');
    for (let i = 0; i < MAG_SIZE * 3; i++) {
      pass(run, 0.15);
      expect(shoot(run, 5, 5, rng)).toContain('shot');
    }
    expect(run.ammo).toBe(MAG_SIZE);
    expect(run.reload).toBe(0);
    pass(run, POWER_SECONDS.rapid);
    expect(run.powers.rapid).toBe(0);
  });

  it('Blast Rounds hurt every zombie near the shot', () => {
    const run = emptyRun();
    const a = place(run, 'orange', 0, 0.3);
    const b = place(run, 'orange', 0.12, 0.3);
    const far = place(run, 'orange', -0.9, 0.9);
    givePower(run, 'blast');
    fire(run, () => bodyOf(a));
    expect(a.hp).toBe(a.maxHp - 2 * BODY_DAMAGE);
    expect(b.hp).toBe(b.maxHp - BODY_DAMAGE);
    expect(far.hp).toBe(far.maxHp);
  });

  it('Freeze stops every zombie where it stands, biting included', () => {
    const run = emptyRun();
    const walker = place(run, 'blue', 0, 0.5);
    place(run, 'green', 0.5, 0);
    givePower(run, 'freeze');
    pass(run, POWER_SECONDS.freeze - 0.5);
    expect(walker.d).toBe(0.5);
    expect(run.fence).toBe(FENCE_MAX);
    pass(run, 2);
    expect(walker.d).toBeLessThan(0.5);
    expect(run.fence).toBeLessThan(FENCE_MAX);
  });

  it('Double Points doubles what a pop is worth', () => {
    const run = emptyRun();
    givePower(run, 'double');
    fire(run, () => bodyOf(place(run, 'blue')));
    expect(run.score).toBe(KINDS.blue.points * 2);
  });

  it('a Repair Kit mends the fence, never past new', () => {
    const run = emptyRun();
    run.fence = 40;
    givePower(run, 'repair');
    expect(run.fence).toBe(40 + REPAIR_AMOUNT);
    givePower(run, 'repair');
    givePower(run, 'repair');
    expect(run.fence).toBe(FENCE_MAX);
  });

  it('a Big Gust throws every zombie back, never past the far end', () => {
    const run = emptyRun();
    const near = place(run, 'green', 0, 0.1);
    const far = place(run, 'green', 0.5, 0.9);
    givePower(run, 'shove');
    expect(near.d).toBeCloseTo(0.1 + SHOVE_BACK);
    expect(far.d).toBe(1);
  });
  it('Lightning strikes every zombie on the field', () => {
    const run = emptyRun();
    place(run, 'green', -0.5, 0.9);
    const brute = place(run, 'orange', 0.5, 0.2);
    givePower(run, 'zap');
    expect(run.zombies).toEqual([brute]);
    expect(brute.hp).toBe(brute.maxHp - ZAP_DAMAGE);
  });

  it('Heavy Rounds hit twice as hard', () => {
    const run = emptyRun();
    const brute = place(run, 'orange');
    givePower(run, 'heavy');
    fire(run, () => bodyOf(brute));
    expect(brute.hp).toBe(brute.maxHp - BODY_DAMAGE * 2);
  });

  it('a Fence Shield stops every bite while it lasts', () => {
    const run = emptyRun();
    place(run, 'green', 0, 0);
    givePower(run, 'shield');
    pass(run, POWER_SECONDS.shield - 0.5);
    expect(run.fence).toBe(FENCE_MAX);
    pass(run, 0.5 + BITE_EVERY + 0.1);
    expect(run.fence).toBeLessThan(FENCE_MAX);
  });

  it('Sticky Mud halves how far zombies walk while it lasts', () => {
    const [free, stuck] = [emptyRun(), emptyRun()];
    const walker = place(free, 'green', 0, 0.9);
    const slowed = place(stuck, 'green', 0, 0.9);
    givePower(stuck, 'slow');
    pass(free, 2);
    pass(stuck, 2);
    expect(0.9 - slowed.d).toBeCloseTo((0.9 - walker.d) * SLOW_PACE);
  });

  it('with Eagle Eye a body hit counts as a head shot', () => {
    const run = emptyRun();
    const brute = place(run, 'orange');
    givePower(run, 'sharp');
    expect(fire(run, () => bodyOf(brute))).toContain('head');
    expect(brute.hp).toBe(brute.maxHp - HEAD_DAMAGE);
    expect(run.headshots).toBe(1);
  });

  it('a Mega Hammer lands on the one zombie nearest the fence', () => {
    const run = emptyRun();
    givePower(run, 'hammer'); // Nobody there: nothing happens.
    const far = place(run, 'orange', -0.5, 0.9);
    place(run, 'orange', 0.5, 0.2);
    givePower(run, 'hammer');
    expect(HAMMER_DAMAGE).toBeGreaterThanOrEqual(far.maxHp);
    expect(run.zombies).toEqual([far]);
    expect(far.hp).toBe(far.maxHp);
  });

  it('with a Spiky Fence a zombie that bites hurts itself', () => {
    const run = emptyRun();
    const biter = place(run, 'orange', 0, 0);
    givePower(run, 'thorns');
    pass(run, 1.5);
    expect(run.fence).toBeLessThan(FENCE_MAX);
    expect((biter.maxHp - biter.hp) % THORN_DAMAGE).toBe(0);
    expect(biter.hp).toBeLessThan(biter.maxHp);
  });

  it('a Lucky Clover brings the next balloon sooner, and a Treasure Chest pays out at once', () => {
    const [plain, lucky] = [emptyRun(), emptyRun()];
    plain.balloonIn = lucky.balloonIn = 9;
    givePower(lucky, 'lucky');
    pass(plain, 2);
    pass(lucky, 2);
    expect(plain.balloonIn).toBeLessThan(9);
    expect(9 - lucky.balloonIn).toBeCloseTo((9 - plain.balloonIn) * LUCKY_PACE);

    const rich = emptyRun();
    givePower(rich, 'treasure');
    expect(rich.score).toBe(TREASURE_POINTS);
  });
});
