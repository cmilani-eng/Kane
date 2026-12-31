/** The characters, hostile ones and heroes, on the real Matter.js. */
import { describe, expect, it } from 'vitest';
import { SKINS } from './ragdollArt';
import { HEAL, STRIKES, WORN_DOWN } from './ragdollCharacters';
import { BOSS_SKIN, CLOWN_SKIN, DJ_SKIN, FOOTBALLER_SKIN, MEDIC_SKIN, SECTIONS, SOLDIER_SKIN, THROWER_SKIN, skinOf } from './ragdollDummies';
import { isDead } from './ragdollHealth';
import { makeStandingWorld, pinGap, run } from './ragdollTestkit.testkit';
import type { RagdollWorld } from './ragdollWorld';

const hurls = (world: RagdollWorld) => world.drain().filter((event) => event.type === 'hurled');

describe('the white dummy', () => {
  it('is the only one with a headband', () => {
    expect(SKINS.map((skin) => !!skin.headband)).toEqual(SKINS.map((_, i) => i === THROWER_SKIN));
  });

  it.each([
    ['left', 200, 280, 1],
    ['right', 1100, 1020, -1],
  ])('throws a neighbour across the map from the %s', (_side, x, near, way) => {
    const world = makeStandingWorld(1300, 600);
    const white = world.addFigure(x, 520, THROWER_SKIN)!;
    const other = world.addFigure(near, 520, 0)!;
    const group = other.rig.list[0].collisionFilter.group;
    let furthest = 0;
    let thrown = 0;
    run(world, 240, () => {
      thrown += hurls(world).length;
      furthest = Math.max(furthest, (other.rig.parts.chest.position.x - x) * way);
      expect(pinGap(other)).toBeLessThan(12);
    });
    expect(thrown).toBeGreaterThanOrEqual(1);
    expect(furthest).toBeGreaterThan(800);
    expect(white.health).toBeGreaterThan(0);
    run(world, 60);
    expect(other.rig.list[0].collisionFilter.group).toBe(group);
  });

  it.each(SECTIONS.heroes)('throws a hero too, however strong (skin %i)', (skin) => {
    const world = makeStandingWorld(1300, 600);
    world.addFigure(200, 520, THROWER_SKIN);
    const hero = world.addFigure(280, 520, skin)!;
    hero.chillMs = 3000;
    let thrown = 0;
    run(world, 150, () => {
      thrown += hurls(world).length;
    });
    expect(thrown).toBe(1);
  });

  it('gets its throws in against a strong hero, which beats it all the same, whoever came first', () => {
    for (const skins of [[SOLDIER_SKIN, THROWER_SKIN], [THROWER_SKIN, SOLDIER_SKIN]]) {
      const world = makeStandingWorld(1300, 600);
      const pair = skins.map((skin, i) => world.addFigure(400 + i * 300, 520, skin)!);
      let thrown = 0;
      run(world, 3000, () => {
        thrown += hurls(world).length;
      });
      expect(thrown).toBeGreaterThan(0);
      expect(pair.map(isDead)).toEqual(skins.map((skin) => skin === THROWER_SKIN));
    }
  }, 30_000);

  it('walks across the room to get to someone', () => {
    const world = makeStandingWorld(1300, 600);
    const white = world.addFigure(150, 520, THROWER_SKIN)!;
    world.addFigure(800, 520, 0);
    let thrown = 0;
    let furthest = 0;
    run(world, 600, () => {
      thrown += hurls(world).length;
      furthest = Math.max(furthest, white.rig.parts.chest.position.x);
    });
    expect(furthest).toBeGreaterThan(650);
    expect(thrown).toBeGreaterThanOrEqual(1);
  });

  it('does not walk off the edge of a shelf', () => {
    const world = makeStandingWorld(1300, 600);
    world.addThing('plank', 300, 400);
    const white = world.addFigure(300, 310, THROWER_SKIN)!;
    world.addFigure(700, 380, 0);
    run(world, 300);
    expect(white.rig.parts.chest.position.y).toBeLessThan(400);
  });

  it('leaves everyone alone while dummies are floppy, and plain dummies never throw', () => {
    const world = makeStandingWorld();
    world.setStanding(false);
    world.addFigure(300, 520, THROWER_SKIN);
    world.addFigure(360, 520, 0);
    run(world, 240);
    expect(hurls(world)).toHaveLength(0);
    const plain = makeStandingWorld();
    plain.addFigure(300, 520, 1);
    plain.addFigure(360, 520, 0);
    run(plain, 240);
    expect(hurls(plain)).toHaveLength(0);
  });

  it('lets go when it is taken away, and copes when the one it holds is', () => {
    const world = makeStandingWorld();
    const white = world.addFigure(300, 520, THROWER_SKIN)!;
    const other = world.addFigure(370, 520, 0)!;
    const group = other.rig.list[0].collisionFilter.group;
    let lifted = false;
    for (let i = 0; i < 200 && !lifted; i++) {
      run(world, 1);
      lifted = other.rig.list[0].collisionFilter.group !== group;
    }
    expect(lifted).toBe(true);
    world.remove(white);
    run(world, 60);
    expect(other.rig.list[0].collisionFilter.group).toBe(group);

    const again = world.addFigure(other.rig.parts.chest.position.x > 450 ? 200 : 700, 520, THROWER_SKIN)!;
    run(world, 30);
    world.remove(other);
    run(world, 120);
    expect(world.figures.has(again.id)).toBe(true);
  });

  it('keeps a full room in one piece for a good while', () => {
    const world = makeStandingWorld(1300, 600);
    for (let i = 0; i < 8; i++) world.addFigure(100 + i * 155, 520, i % 4 === 0 ? THROWER_SKIN : i % 6);
    let thrown = 0;
    run(world, 900, (frame) => {
      // Late on: the wave leaves a heap by the wall that takes a while to sort itself out.
      if (frame === 700) world.tsunami.start();
      thrown += hurls(world).length;
    });
    expect(thrown).toBeGreaterThan(3);
    expect(world.figures.size).toBe(8);
  }, 30_000);
});

const chestX = (figure: { rig: { parts: { chest: { position: { x: number } } } } }) => figure.rig.parts.chest.position.x;

describe('the rainbow boss', () => {
  it('has five times the bulk and ten times the health of a plain dummy, and stands up', () => {
    const world = makeStandingWorld(1300, 600);
    const plain = world.addFigure(1200, 520, 0)!;
    const boss = world.addFigure(300, 400, BOSS_SKIN)!;
    expect(boss.mass / plain.mass).toBeCloseTo(5, 0);
    expect(boss.health).toBe(plain.health * 10);
    run(world, 120);
    expect(world.balance.stance(boss.id)).toBe('up');
    expect(pinGap(boss)).toBeLessThan(6);
  });

  it('can stand in the low room of a phone on its side', () => {
    const world = makeStandingWorld(1200, 245);
    const boss = world.addFigure(500, 120, BOSS_SKIN)!;
    run(world, 200);
    expect(world.balance.stance(boss.id)).toBe('up');
  });

  it('walks up to the others and eats them all, the white one too', () => {
    const world = makeStandingWorld(1300, 600);
    const boss = world.addFigure(250, 400, BOSS_SKIN)!;
    world.addFigure(520, 520, 0);
    world.addFigure(800, 520, THROWER_SKIN);
    let eaten = 0;
    run(world, 1200, () => {
      eaten += world.drain().filter((event) => event.type === 'eaten').length;
    });
    expect(eaten).toBe(2);
    expect([...world.figures.keys()]).toEqual([boss.id]);
  }, 30_000);
});

describe('the soldier', () => {
  it('beats the white dummy, walking past a bystander it leaves alone', () => {
    const world = makeStandingWorld(1300, 600);
    const soldier = world.addFigure(200, 520, SOLDIER_SKIN)!;
    const plain = world.addFigure(350, 520, 0)!;
    const white = world.addFigure(1000, 520, THROWER_SKIN)!;
    const targets = new Set<number>();
    run(world, 1500, () => {
      for (const event of world.drain()) if (event.type === 'punch') targets.add(event.target);
    });
    expect(targets).toEqual(new Set([white.id]));
    expect(isDead(white)).toBe(true);
    expect(isDead(soldier)).toBe(false);
    expect(world.figures.has(plain.id)).toBe(true);
  }, 30_000);

  it('hurts the boss but loses to it alone, and is only eaten once worn down', () => {
    const world = makeStandingWorld(1300, 600);
    const boss = world.addFigure(400, 400, BOSS_SKIN)!;
    const soldier = world.addFigure(700, 520, SOLDIER_SKIN)!;
    let healthWhenEaten = Infinity;
    run(world, 1800, () => {
      if (world.drain().some((event) => event.type === 'eaten')) healthWhenEaten = soldier.health;
    });
    expect(boss.health).toBeLessThan(boss.full);
    expect(boss.health).toBeGreaterThan(boss.full / 4);
    expect(healthWhenEaten).toBeLessThanOrEqual(WORN_DOWN);
  }, 30_000);

  it.each([600, 260])('leaps over a bystander on its way, and is solid otherwise, in a room %i high', (height) => {
    const world = makeStandingWorld(1300, height);
    const soldier = world.addFigure(200, height - 80, SOLDIER_SKIN)!;
    const plain = world.addFigure(400, height - 80, 0)!;
    const foe = world.addFigure(900, height - 80, skinOf('zombie'))!;
    foe.chillMs = Infinity;
    let leapt = false;
    run(world, 400, () => {
      const leaping = world.balance.isLeaping(soldier.id);
      leapt ||= leaping;
      if (!leaping && world.balance.stance(soldier.id) === 'up') expect(Math.abs(chestX(soldier) - chestX(plain))).toBeGreaterThan(35);
      expect(pinGap(soldier)).toBeLessThan(12);
    });
    expect(leapt).toBe(true);
    expect(foe.health).toBeLessThan(100);
    expect(world.balance.stance(plain.id)).toBe('up');
    expect(plain.health).toBe(100);
  });

  it('stands about when nobody is hostile', () => {
    const world = makeStandingWorld();
    const soldier = world.addFigure(300, 520, SOLDIER_SKIN)!;
    world.addFigure(600, 520, 0);
    run(world, 240);
    expect(chestX(soldier)).toBeGreaterThan(280);
    expect(chestX(soldier)).toBeLessThan(320);
  });
});

describe('the medic', () => {
  it('gets a fallen friend back on its feet, and leaves the hostile ones be', () => {
    const world = makeStandingWorld(1300, 600);
    world.addFigure(200, 520, MEDIC_SKIN);
    const friend = world.addFigure(500, 520, 0)!;
    const white = world.addFigure(1150, 520, THROWER_SKIN)!;
    run(world, 60);
    world.hurt(friend, 100);
    world.hurt(white, 100);
    expect(isDead(friend)).toBe(true);
    let heals = 0;
    run(world, 900, () => {
      heals += world.drain().filter((event) => event.type === 'trick' && event.what === 'heal').length;
    });
    expect(heals).toBe(Math.ceil(100 / HEAL));
    expect(friend.health).toBe(100);
    expect(world.balance.stance(friend.id)).toBe('up');
    expect(isDead(white)).toBe(true);
  }, 30_000);
});

describe('the clown', () => {
  it('ties balloons on a normal dummy until it floats away, but none on a hero', () => {
    const world = makeStandingWorld(1000, 600);
    world.addFigure(300, 520, CLOWN_SKIN);
    const friend = world.addFigure(500, 520, 0)!;
    // Nearer, and busy with nobody.
    const hero = world.addFigure(380, 520, SOLDIER_SKIN)!;
    let highest = Infinity;
    run(world, 1200, () => {
      highest = Math.min(highest, friend.rig.parts.chest.position.y);
    });
    expect(world.balloons.size).toBe(4);
    expect([...world.balloons.values()].some(({ rope }) => hero.rig.list.includes(rope.b.body!))).toBe(false);
    expect(highest).toBeLessThan(250);
  }, 30_000);
});

describe('the footballer', () => {
  it('fetches a ball even from the corner and kicks it across the room, again and again', () => {
    const world = makeStandingWorld(1000, 600);
    const player = world.addFigure(500, 520, FOOTBALLER_SKIN)!;
    const ball = world.addThing('ball', 978, 570)!;
    let kicks = 0;
    let left = Infinity;
    run(world, 1500, () => {
      kicks += world.drain().filter((event) => event.type === 'trick' && event.what === 'kick').length;
      left = Math.min(left, ball.body.position.x);
    });
    expect(kicks).toBeGreaterThan(2);
    expect(left).toBeLessThan(400);
    expect(isDead(player)).toBe(false);
  }, 30_000);
});

describe('the DJ', () => {
  it('keeps the white dummy dancing instead of throwing, until the music stops', () => {
    const world = makeStandingWorld(1000, 600);
    const dj = world.addFigure(500, 520, DJ_SKIN)!;
    const white = world.addFigure(400, 520, THROWER_SKIN)!;
    world.addFigure(600, 520, 0);
    let thrown = 0;
    run(world, 600, () => {
      thrown += hurls(world).length;
    });
    expect(thrown).toBe(0);
    expect(world.balance.stance(white.id)).toBe('up');
    world.remove(dj);
    run(world, 600, () => {
      thrown += hurls(world).length;
    });
    expect(thrown).toBeGreaterThan(0);
  }, 30_000);
});

describe('the sections', () => {
  it('have every dummy once: 7 hostile, 10 heroes, and 9 plain colours, the clown, the footballer and the DJ besides the mix', () => {
    expect([SECTIONS.hostile.length, SECTIONS.heroes.length, SECTIONS.normal.length]).toEqual([7, 10, 13]);
    const skins = Object.values(SECTIONS).flat().filter((choice) => choice !== 'mix') as number[];
    expect(skins.sort((a, b) => a - b)).toEqual(SKINS.map((_, i) => i));
  });
});

describe('the fighters', () => {
  const HOSTILE = ['ninja', 'wizard', 'robot', 'vampire'] as const;
  const HEROES = ['knight', 'superhero', 'ice', 'firefighter', 'cowboy', 'wrestler', 'butcher'] as const;

  it.each(HOSTILE)('the %s goes for a plain dummy but not for another hostile one', (role) => {
    const world = makeStandingWorld(1300, 600);
    world.addFigure(300, 520, skinOf(role));
    const mate = world.addFigure(180, 520, skinOf(role === 'robot' ? 'wizard' : 'robot'))!;
    mate.chillMs = Infinity;
    const plain = world.addFigure(700, 520, 0)!;
    run(world, 600);
    expect(plain.health).toBeLessThan(100);
    expect(mate.health).toBe(mate.full);
  }, 30_000);

  it.each(HEROES)('the %s gets past a bystander and wears a hostile dummy down', (role) => {
    const world = makeStandingWorld(1300, 600);
    const hero = world.addFigure(200, 520, skinOf(role))!;
    const plain = world.addFigure(330, 520, 0)!;
    const foe = world.addFigure(900, 520, skinOf('zombie'))!;
    foe.chillMs = 4000;
    let tumbles = 0;
    run(world, 900, () => {
      tumbles = Math.max(tumbles, pinGap(foe));
    });
    expect(foe.health).toBeLessThanOrEqual(60);
    expect(hero.health).toBeGreaterThan(0);
    // The wrestler may throw one into the other.
    expect(plain.health).toBeGreaterThan(80);
    expect(tumbles).toBeLessThan(14);
  }, 30_000);

  it('the wrestler leaves a normal dummy alone, and carries a hostile one along before throwing it', () => {
    const world = makeStandingWorld(1300, 600);
    const wrestler = world.addFigure(200, 520, skinOf('wrestler'))!;
    const plain = world.addFigure(140, 520, 0)!;
    run(world, 200);
    expect(world.balance.stance(plain.id)).toBe('up');
    expect(Math.abs(chestX(plain) - 140)).toBeLessThan(15);
    const other = world.addFigure(280, 520, skinOf('ninja'))!;
    const { chest } = other.rig.parts;
    let start: number | null = null;
    let walked = 0;
    let thrown = 0;
    // Long enough for one throw; the ninja would hit it meanwhile.
    other.chillMs = 1000;
    run(world, 260, () => {
      thrown += hurls(world).length;
      const above = wrestler.rig.parts.chest.position.y - chest.position.y;
      if (thrown || above < 25) return;
      start ??= chestX(wrestler);
      walked = Math.max(walked, chestX(wrestler) - start);
      expect(Math.abs(chest.position.x - chestX(wrestler))).toBeLessThan(45);
      expect(pinGap(other)).toBeLessThan(12);
    });
    expect(walked).toBeGreaterThan(150);
    expect(thrown).toBe(1);
    expect(other.health).toBeLessThan(other.full);
    expect(plain.health).toBe(100);
  }, 30_000);

  it('the butcher has twice the health of the boss, five times its blow, and wins', () => {
    const world = makeStandingWorld(1300, 600);
    const butcher = world.addFigure(700, 520, skinOf('butcher'))!;
    const boss = world.addFigure(400, 480, BOSS_SKIN)!;
    expect(butcher.full).toBe(boss.full * 2);
    expect(STRIKES.butcher!.damage).toBe(STRIKES.boss!.damage * 5);
    run(world, 1500);
    expect(isDead(boss)).toBe(true);
    expect(butcher.health).toBeGreaterThan(1500);
  }, 30_000);

  it('the zombie turns plain dummies into zombies, one after another, and no more dummies come of it', () => {
    const world = makeStandingWorld(1000, 600);
    world.addFigure(200, 520, skinOf('zombie'));
    world.addFigure(400, 520, 0);
    world.addFigure(650, 520, 3);
    run(world, 1200);
    expect([...world.figures.values()].map((figure) => figure.skin)).toEqual([1, 2, 3].map(() => skinOf('zombie')));
  }, 30_000);

  it('the vampire keeps the health it takes', () => {
    const world = makeStandingWorld(1000, 600);
    const vampire = world.addFigure(300, 520, skinOf('vampire'))!;
    world.addFigure(400, 520, 0);
    vampire.health = 50;
    run(world, 200);
    expect(vampire.health).toBeGreaterThan(50);
  });

  it('one that is frozen stands still, and carries on afterwards', () => {
    const world = makeStandingWorld(1300, 600);
    const ninja = world.addFigure(200, 520, skinOf('ninja'))!;
    world.addFigure(900, 520, 0);
    ninja.chillMs = 3000;
    run(world, 170);
    expect(Math.abs(chestX(ninja) - 200)).toBeLessThan(15);
    run(world, 200);
    expect(chestX(ninja)).toBeGreaterThan(400);
  });

  it('the scientist cures several at once', () => {
    const world = makeStandingWorld(1000, 600);
    world.addFigure(500, 520, skinOf('scientist'));
    const friends = [420, 580].map((x) => world.addFigure(x, 520, 0)!);
    run(world, 30);
    for (const friend of friends) world.hurt(friend, 100);
    run(world, 900);
    for (const friend of friends) expect(friend.health).toBe(100);
  }, 30_000);

  it('a full room of all sorts stays in one piece', () => {
    const world = makeStandingWorld(1300, 600);
    (['robot', 'wizard', 'ninja', 'vampire', 'knight', 'superhero', 'cowboy', 'wrestler'] as const).forEach((role, i) => world.addFigure(100 + i * 155, 520, skinOf(role)));
    run(world, 900, () => {
      for (const figure of world.figures.values()) {
        const { x, y } = figure.rig.parts.chest.position;
        expect(x > 0 && x < 1300 && y > 0 && y < 600).toBe(true);
      }
    });
    expect(world.figures.size).toBe(8);
  }, 30_000);
});
