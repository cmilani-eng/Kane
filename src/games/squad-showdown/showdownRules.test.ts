import { describe, expect, it } from 'vitest';
import {
  KILLS_TO_WIN,
  MODE_IDS,
  MAPS,
  MAP_IDS,
  SIDES,
  SIDE_IDS,
  SMOKE_SIZE,
  SMOKE_TIME,
  sees,
  SLIDE_SPEED,
  SLIDE_TIME,
  SPEED,
  SPRINT,
  ARENA,
  BODY,
  CLEAR,
  SAFE_TIME,
  WEAPONS,
  WEAPON_IDS,
  applyFire,
  botInput,
  clearLine,
  createBot,
  heardFrom,
  createWorld,
  packFire,
  packState,
  pickTeam,
  practiceSeats,
  readRoom,
  scoreOf,
  stepWorld,
  teamSizes,
  teamsFit,
  unpackFire,
  unpackState,
  winnerOf,
  type Fighter,
  type Input,
  type Seat,
  type ShowdownEvent,
  type World,
} from './showdownRules';

const TICK = 1 / 60;
const still: Input = { x: 0, y: 0, aim: 0, fire: false };
const duel = (a: Seat['weapon'], b: Seat['weapon'] = 'sword'): World =>
  createWorld([
    { id: 'a', team: 0, weapon: a },
    { id: 'b', team: 1, weapon: b },
  ]);
const all = (world: World): Set<string> => new Set(world.fighters.map((fighter) => fighter.id));
/** Steps until `done`, for at most `seconds`; returns the seconds it took. */
function run(world: World, seconds: number, inputs: (id: string) => Input | undefined, done: () => boolean, owned = all(world)): number {
  for (let step = 0; step < seconds / TICK; step++) {
    if (done()) return step * TICK;
    const now = new Map(world.fighters.flatMap(({ id }) => (inputs(id) ? [[id, inputs(id)!] as const] : [])));
    stepWorld(world, TICK, now, owned, () => 0.5);
  }
  return Infinity;
}

describe('the five weapons', () => {
  it('each has a strength and a weakness of its own', () => {
    const best = (pick: (id: (typeof WEAPON_IDS)[number]) => number): string =>
      [...WEAPON_IDS].sort((a, b) => pick(b) - pick(a))[0]!;
    expect(best((id) => WEAPONS[id].move)).toBe('sword'); // fastest on its feet
    expect(best((id) => -WEAPONS[id].range)).toBe('sword'); // shortest reach
    expect(best((id) => WEAPONS[id].range)).toBe('sniper');
    expect(best((id) => WEAPONS[id].damage)).toBe('sniper');
    expect(best((id) => WEAPONS[id].bounces)).toBe('slingshot');
    expect(best((id) => WEAPONS[id].blast)).toBe('rpg');
    expect(best((id) => WEAPONS[id].cooldown)).toBe('rpg'); // slowest to reload
    expect(best((id) => WEAPONS[id].damage / WEAPONS[id].cooldown)).toBe('minigun'); // most damage a second
    expect(best((id) => -WEAPONS[id].move)).toBe('minigun'); // heaviest
  });

  it.each(WEAPON_IDS)('%s knocks out an enemy who stands in front of it', (weapon) => {
    const world = duel(weapon);
    const [a, b] = world.fighters as [World['fighters'][0], World['fighters'][0]];
    Object.assign(a, { x: 700, y: 200, safe: 0 });
    Object.assign(b, { x: 700 + (weapon === 'sword' ? 60 : 300), y: 200, safe: 0 });
    const took = run(world, 12, (id) => (id === 'a' ? { ...still, fire: true } : still), () => b.deaths > 0);
    expect(took).toBeLessThan(12);
    expect(scoreOf(world, 0)).toBe(1);
  });

  it('a sword does not reach across the arena, and a wall stops a bullet', () => {
    const sword = duel('sword');
    run(sword, 2, (id) => (id === 'a' ? { ...still, fire: true } : still), () => false);
    expect(sword.fighters[1]!.hp).toBe(sword.fighters[1]!.maxHp);

    // The middle wall stands between the two ends at half height.
    const sniper = duel('sniper');
    for (const fighter of sniper.fighters) fighter.safe = 0;
    run(sniper, 4, (id) => (id === 'a' ? { ...still, fire: true } : still), () => false);
    expect(sniper.fighters[1]!.hp).toBe(sniper.fighters[1]!.maxHp);
  });

  it('a slingshot stone bounces off a wall', () => {
    const world = duel('slingshot');
    Object.assign(world.fighters[0]!, { x: 100, y: 60 });
    stepWorld(world, TICK, new Map([['a', { ...still, aim: -Math.PI / 2, fire: true }]]), all(world), () => 0.5);
    run(world, 0.3, () => undefined, () => false);
    expect(world.shots).toHaveLength(1);
    expect(world.shots[0]!.vy).toBeGreaterThan(0); // it went up, and now comes down
  });

  it('a rocket hurts the one who fires it into a wall beside them', () => {
    const world = duel('rpg');
    const a = world.fighters[0]!;
    Object.assign(a, { x: 60, y: 500, safe: 0 });
    run(world, 1, (id) => (id === 'a' ? { ...still, aim: Math.PI, fire: true } : still), () => a.hp < a.maxHp);
    expect(a.hp).toBe(a.maxHp - WEAPONS.rpg.damage);
  });
});

describe('a match', () => {
  it('a knocked-out fighter comes back at its own end, and cannot be hurt at once', () => {
    const world = duel('sword');
    const [a, b] = world.fighters as [World['fighters'][0], World['fighters'][0]];
    Object.assign(a, { x: 700, y: 200, safe: 0 });
    Object.assign(b, { x: 760, y: 200, safe: 0 });
    run(world, 3, (id) => (id === 'a' ? { ...still, fire: true } : still), () => b.hp <= 0);
    expect(b.respawn).toBeCloseTo(MAPS.arena.respawn, 1);
    run(world, MAPS.arena.respawn + 0.1, () => still, () => b.hp > 0);
    expect(b).toMatchObject({ ...b.home, hp: b.maxHp });
    expect(b.safe).toBeGreaterThan(0);
  });

  it('a practice bot comes back somewhere new, out of sight and away from its enemy; the player at their own end, unless an enemy waits there', () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const world = createWorld(practiceSeats('1v1', 'sniper', random));
    const [me, foe] = world.fighters as [Fighter, Fighter];
    const spots = new Set<string>();
    for (let n = 0; n < 100; n++) {
      // The player waits beside the place the bot started from, and knocks it out there.
      Object.assign(me, { x: foe.home.x - 60, y: foe.home.y });
      Object.assign(foe, foe.home, { hp: 0, respawn: 0 });
      stepWorld(world, TICK, new Map(), all(world), random);
      expect(foe).toMatchObject({ hp: foe.maxHp, safe: SAFE_TIME });
      expect(clearLine(me.x, me.y, foe.x, foe.y)).toBe(false);
      expect(Math.hypot(foe.x - me.x, foe.y - me.y)).toBeGreaterThanOrEqual(400);
      expect(Math.hypot(foe.x - foe.home.x, foe.y - foe.home.y)).toBeGreaterThanOrEqual(400);
      spots.add(`${Math.round(foe.x / 100)},${Math.round(foe.y / 100)}`);
    }
    expect(spots.size).toBeGreaterThan(10);

    // The player comes back at their own end while the bot is far off…
    Object.assign(foe, foe.home);
    Object.assign(me, { hp: 0, respawn: 0 });
    stepWorld(world, TICK, new Map(), all(world), random);
    expect(me).toMatchObject(me.home);
    // …but not when the bot that knocked them out is still standing there.
    for (let n = 0; n < 30; n++) {
      Object.assign(foe, { x: me.home.x + 60, y: me.home.y });
      Object.assign(me, me.home, { hp: 0, respawn: 0 });
      stepWorld(world, TICK, new Map(), all(world), random);
      expect(me).toMatchObject({ hp: me.maxHp, safe: SAFE_TIME });
      expect(clearLine(foe.x, foe.y, me.x, me.y)).toBe(false);
      expect(Math.hypot(foe.x - me.x, foe.y - me.y)).toBeGreaterThanOrEqual(400);
    }
  });

  it(`is won at ${KILLS_TO_WIN} knock-outs, or when the other team has left`, () => {
    const world = duel('sword');
    expect(winnerOf(world)).toBeNull();
    world.fighters[1]!.deaths = KILLS_TO_WIN;
    expect(winnerOf(world)).toBe(0);
    world.fighters[1]!.deaths = 0;
    world.fighters[0]!.gone = true;
    expect(winnerOf(world)).toBe(1);
  });

  it('only the browser that owns a fighter takes its health off', () => {
    const world = duel('sword');
    const [a, b] = world.fighters as [World['fighters'][0], World['fighters'][0]];
    Object.assign(a, { x: 700, y: 200 });
    Object.assign(b, { x: 760, y: 200, safe: 0 });
    const events: ShowdownEvent[] = [];
    applyFire(world, { by: 'a', weapon: 'sword', x: 700, y: 200, a: 0 }, new Set(['a']), events);
    expect(b.hp).toBe(b.maxHp);
    expect(events).toEqual([{ kind: 'hit', x: 760, y: 200 }]); // still shown
    applyFire(world, { by: 'a', weapon: 'sword', x: 700, y: 200, a: 0 }, new Set(['b']), events);
    expect(b.hp).toBe(b.maxHp - WEAPONS.sword.damage);
  });

  it('gives the smaller team the health of the bigger one', () => {
    const world = createWorld(practiceSeats('5v1', 'sword', () => 0));
    expect(world.fighters.filter((f) => f.team === 0).map((f) => f.maxHp)).toEqual([100, 100, 100, 100, 100]);
    expect(world.fighters.filter((f) => f.team === 1).map((f) => f.maxHp)).toEqual([500]);
  });
});

describe('teams', () => {
  it.each(MODE_IDS)('%s: practice fills both teams with bots', (mode) => {
    const seats = practiceSeats(mode, 'rpg', Math.random);
    expect(seats[0]).toEqual({ id: 'me', team: 0, weapon: 'rpg', side: 'grenade' });
    expect(teamsFit(mode, seats.map((seat) => seat.team))).toBe(true);
    expect(seats).toHaveLength(teamSizes(mode)[0] + teamSizes(mode)[1]);
  });

  it('with friends, a match needs exactly the players the mode names', () => {
    expect(teamsFit('2v1', [0, 0, 1])).toBe(true);
    expect(teamsFit('2v1', [0, 1])).toBe(false);
    expect(teamsFit('2v1', [0, 1, 1])).toBe(false);
    expect(teamsFit('5v5', [0, 0, 0, 0, 0, 1, 1, 1, 1])).toBe(false);
  });

  it('a newcomer takes the first free seat', () => {
    expect(pickTeam('3v1', [])).toBe(0);
    expect(pickTeam('3v1', [0, 0, 0])).toBe(1);
    expect(pickTeam('1v1', [0])).toBe(1);
    expect(pickTeam('1v1', [0, 1, 0])).toBe(1); // over-full: the emptier team
  });
});

describe('practice bots', () => {
  // Every weapon against itself from both ends, and full teams with any weapons: nobody is left stuck behind a wall.
  const fights: [string, Seat[]][] = [
    ...WEAPON_IDS.map((weapon): [string, Seat[]] => [weapon, [{ id: 'a', team: 0, weapon }, { id: 'b', team: 1, weapon }]]),
    ...(['5v5', '3v1', '5v3'] as const).map((mode): [string, Seat[]] => [mode, practiceSeats(mode, 'sniper', () => 0.99)]),
  ];
  it.each(fights)('%s: they fight until one team has won', (_name, seats) => {
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const world = createWorld(seats);
    const bots = new Map(world.fighters.map(({ id }) => [id, createBot(random)]));
    let steps = 0;
    while (winnerOf(world) === null && steps++ < 60 * 600) {
      const inputs = new Map(world.fighters.filter((f) => f.hp > 0).map((f) => [f.id, botInput(world, f, bots.get(f.id)!, TICK, random)]));
      stepWorld(world, TICK, inputs, all(world), random);
    }
    expect(winnerOf(world)).not.toBeNull();
  });
});

describe('the three side weapons', () => {
  /** Blue throws at red, 300 away along the bottom of the arena, where no wall is. */
  const thrower = (side: (typeof SIDE_IDS)[number]): [World, Fighter, Fighter] => {
    const world = createWorld([{ id: 'a', team: 0, weapon: 'sword', side }, { id: 'b', team: 1, weapon: 'sword' }]);
    const [a, b] = world.fighters as [Fighter, Fighter];
    Object.assign(a, { x: 200, y: 900, safe: 0 });
    Object.assign(b, { x: 500, y: 900, safe: 0 });
    return [world, a, b];
  };
  const toss = (id: string): Input => (id === 'a' ? { ...still, toss: true } : still);

  it.each(SIDE_IDS)('a fighter carries so many of the %s, and gets them back with a new life', (side) => {
    const [world, a] = thrower(side);
    let thrown = 0;
    for (let step = 0; step < 20 / TICK; step++) {
      thrown += stepWorld(world, TICK, new Map([['a', { ...still, aim: -Math.PI / 2, toss: true }]]), new Set(['a']), () => 0.5).filter((e) => e.kind === 'fire').length;
    }
    expect(thrown).toBe(SIDES[side].count);
    expect(a.sides).toBe(0);
    Object.assign(a, { hp: 0, respawn: 0.01 });
    stepWorld(world, TICK, new Map(), all(world), () => 0.5);
    expect(a.sides).toBe(SIDES[side].count);
  });

  it('a grenade bursts where it stops and hurts whoever is near, a katana only whom it hits', () => {
    const [world, a, b] = thrower('grenade');
    // It lands short of red, who is hurt all the same; blue is far enough from its own grenade.
    Object.assign(b, { x: 200 + SIDES.grenade.range + 80 });
    stepWorld(world, TICK, new Map([['a', toss('a')]]), all(world), () => 0.5);
    run(world, 1.5, () => still, () => false);
    expect(b.hp).toBe(100 - SIDES.grenade.damage);
    expect(a.hp).toBe(100);

    const [blades, , target] = thrower('katana');
    stepWorld(blades, TICK, new Map([['a', toss('a')]]), all(blades), () => 0.5);
    run(blades, 1, () => still, () => false);
    expect(target.hp).toBe(100 - SIDES.katana.damage);
  });

  it('a smoke bomb hurts nobody and leaves a cloud that nobody sees through, for a while', () => {
    const [world, a, b] = thrower('smoke');
    Object.assign(b, { x: 900 });
    stepWorld(world, TICK, new Map([['a', toss('a')]]), all(world), () => 0.5);
    expect(sees(world, a.x, a.y, b.x, b.y)).toBe(true);
    run(world, 1.5, () => still, () => world.smokes.length > 0);
    expect(world.smokes).toHaveLength(1);
    expect(world.smokes[0]!.x).toBeCloseTo(200 + SIDES.smoke.range, -1);
    expect(b.hp).toBe(100);
    expect(sees(world, a.x, a.y, b.x, b.y)).toBe(false);
    // Round the side of it, the view is clear.
    expect(sees(world, a.x, a.y - SMOKE_SIZE * 1.3, b.x, b.y - SMOKE_SIZE * 1.3)).toBe(true);
    // A bot does not shoot into it.
    const shooter = Object.assign(world.fighters[1]!, { x: 700 });
    expect(botInput({ ...world, fighters: [a, { ...shooter, weapon: 'sniper' }] }, { ...shooter, weapon: 'sniper' }, createBot(() => 0.5), TICK, () => 0.5).fire).toBe(false);
    run(world, SMOKE_TIME + 0.1, () => still, () => world.smokes.length === 0);
    expect(world.smokes).toHaveLength(0);
    expect(sees(world, a.x, a.y, b.x, b.y)).toBe(true);
  });
});

describe('running, sliding and jumping', () => {
  const walker = (map: Parameters<typeof createWorld>[1] = 'arena'): [World, Fighter] => {
    const world = createWorld([{ id: 'a', team: 0, weapon: 'sniper' }], map);
    const a = world.fighters[0]!;
    Object.assign(a, { x: 200, y: 900 });
    return [world, a];
  };
  const east = { ...still, x: 1 };

  it('running is faster than walking, and a slide is faster still, then needs a rest', () => {
    const pace = WEAPONS.sniper.move * SPEED;
    const [walk, a] = walker();
    run(walk, 1, () => east, () => false);
    expect(a.x - 200).toBeCloseTo(pace, 0);
    const [sprint, b] = walker();
    run(sprint, 1, () => ({ ...east, sprint: true }), () => false);
    expect(b.x - 200).toBeCloseTo(pace * SPRINT, 0);

    const [slide, c] = walker();
    stepWorld(slide, TICK, new Map([['a', { ...east, slide: true }]]), all(slide), () => 0.5);
    expect(c.slide).toBeGreaterThan(0);
    // It goes the way it started, whatever the keys say, and a second slide has to wait.
    run(slide, SLIDE_TIME + 0.1, () => ({ ...still, y: -1, slide: true }), () => c.slide <= 0);
    expect(Math.abs(c.x - 200 - SPEED * SLIDE_SPEED * SLIDE_TIME)).toBeLessThan(15);
    expect(Math.abs(c.y - 900)).toBeLessThan(5);
    expect(c.slide).toBeLessThan(0);
  });

  it('a slide on the wet deck of the ship carries twice as far', () => {
    const far = (map: 'arena' | 'ship'): number => {
      const [world, a] = walker(map);
      stepWorld(world, TICK, new Map([['a', { ...east, slide: true }]]), all(world), () => 0.5);
      run(world, 3, () => still, () => a.slide <= 0);
      return a.x - 200;
    };
    expect(far('ship') / far('arena')).toBeCloseTo(2, 0);
  });

  it('a shot flies under a fighter at the top of a jump, and hits one on the floor', () => {
    const shootAt = (jump: boolean): number => {
      const world = duel('sniper');
      const [a, b] = world.fighters as [Fighter, Fighter];
      Object.assign(a, { x: 200, y: 900, safe: 0 });
      Object.assign(b, { x: 500, y: 900, safe: 0 });
      // The jump first, and the shot once the feet are over it.
      run(world, 1, (id) => (id === 'b' ? { ...still, jump } : still), () => b.z >= CLEAR || !jump);
      run(world, 0.3, (id) => (id === 'a' ? { ...still, fire: true } : still), () => false);
      return b.hp;
    };
    expect(shootAt(false)).toBeLessThan(100);
    expect(shootAt(true)).toBe(100);
  });

  it('a jump comes back down, and only the bouncy castle keeps everybody bouncing', () => {
    const [world, a] = walker();
    stepWorld(world, TICK, new Map([['a', { ...still, jump: true }]]), all(world), () => 0.5);
    expect(a.z).toBeGreaterThan(0);
    run(world, 2, () => still, () => a.z === 0);
    expect(a.z).toBe(0);
    run(world, 1, () => still, () => false);
    expect(a.z).toBe(0);

    const [castle, b] = walker('castle');
    let top = 0;
    let landings = 0;
    for (let step = 0; step < 3 / TICK; step++) {
      const before = b.z;
      stepWorld(castle, TICK, new Map([['a', still]]), all(castle), () => 0.5);
      top = Math.max(top, b.z);
      if (before > 0 && b.z === 0) landings += 1;
    }
    expect(landings).toBeGreaterThan(2);
    // Higher than a jump anywhere else.
    expect(top).toBeGreaterThan(90);
    // And a bounce is no way to duck a shot there: the other fighter, in the air most of the time, is still hit.
    const fight = createWorld([{ id: 'a', team: 0, weapon: 'minigun' }, { id: 'b', team: 1, weapon: 'sword' }], 'castle');
    const [c, d] = fight.fighters as [Fighter, Fighter];
    Object.assign(c, { x: 200, y: 900, safe: 0 });
    Object.assign(d, { x: 400, y: 900, safe: 0 });
    run(fight, 1, (id) => (id === 'a' ? { ...still, fire: true } : still), () => false);
    expect(d.hp).toBeLessThan(40);
  });

  it.each(MAP_IDS)('on %s a practice bot never jumps and never slides, even when asked to', (map) => {
    const world = createWorld([{ id: 'a', team: 0, weapon: 'sword', bot: true }, { id: 'b', team: 1, weapon: 'sword' }], map);
    const a = world.fighters[0]!;
    let [top, slid] = [0, false];
    for (let step = 0; step < 2 / TICK; step++) {
      stepWorld(world, TICK, new Map([['a', { ...still, y: 1, jump: true, slide: true, sprint: false }]]), all(world), () => 0.5);
      top = Math.max(top, a.z);
      slid ||= a.slide !== 0;
    }
    expect(top).toBe(0);
    expect(slid).toBe(false);
  });

  it('a player who walks off the roof of the skyscraper is knocked out; a bot stops at the edge', () => {
    const fall = (bot: boolean): Fighter => {
      const world = createWorld([{ id: 'a', team: 0, weapon: 'sword', bot }, { id: 'b', team: 1, weapon: 'sword' }], 'skyscraper');
      const a = world.fighters[0]!;
      run(world, 2, (id) => (id === 'a' ? { ...still, x: -1 } : still), () => a.hp <= 0);
      return a;
    };
    expect(fall(false)).toMatchObject({ hp: 0, deaths: 1, x: 0 });
    expect(fall(true)).toMatchObject({ hp: 100, deaths: 0 });
    expect(fall(true).x).toBeLessThan(BODY + 5);
    // Everywhere else the edge is a wall.
    const [world, a] = walker();
    run(world, 2, () => ({ ...still, x: -1 }), () => false);
    expect(a.hp).toBe(100);
    expect(a.x).toBeLessThan(BODY + 5);
  });
});

describe('the five maps', () => {
  it.each(MAP_IDS)('%s is the same from both ends, and leaves every starting place free', (map) => {
    const { walls } = MAPS[map];
    for (const wall of walls) {
      expect(walls.some((other) => other.x === ARENA.w - wall.x - wall.w && other.y === wall.y && other.w === wall.w && other.h === wall.h)).toBe(true);
    }
    const world = createWorld(
      Array.from({ length: 10 }, (_, i): Seat => ({ id: `f${i}`, team: i < 5 ? 0 : 1, weapon: 'sword' })),
      map,
    );
    for (const { home } of world.fighters) {
      expect(walls.some((wall) => home.x > wall.x - 40 && home.x < wall.x + wall.w + 40 && home.y > wall.y - 40 && home.y < wall.y + wall.h + 40)).toBe(false);
    }
  });

  it.each(MAP_IDS)('on %s two practice bots find their way to each other', (map) => {
    let seed = 11;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [y1, y2] of [[500, 500], [120, 880], [880, 500]] as const) {
      const world = createWorld([{ id: 'a', team: 0, weapon: 'sword', bot: true }, { id: 'b', team: 1, weapon: 'sword', bot: true }], map);
      const [a, b] = world.fighters as [Fighter, Fighter];
      Object.assign(a, { y: y1 });
      Object.assign(b, { y: y2 });
      const bots = new Map(world.fighters.map((fighter) => [fighter.id, createBot(random)]));
      let met = false;
      for (let step = 0; step < 40 / TICK && !met; step++) {
        const inputs = new Map(world.fighters.map((fighter) => [fighter.id, botInput(world, fighter, bots.get(fighter.id)!, TICK, random)]));
        met = stepWorld(world, TICK, inputs, all(world), random).some((event) => event.kind === 'fire');
      }
      expect(met).toBe(true);
    }
  });
});

describe('how a blast is heard', () => {
  it('is loudest beside the player and comes from the side it is on', () => {
    const me = { x: 800, y: 500 };
    expect(heardFrom(me, 0, 800, 500)).toEqual({ near: 1, pan: 0 });
    // Facing +x, a blast at greater y is to the right; turned round, it is to the left.
    expect(heardFrom(me, 0, 800, 700).pan).toBeCloseTo(1);
    expect(heardFrom(me, Math.PI, 800, 700).pan).toBeCloseTo(-1);
    expect(heardFrom(me, 0, 1000, 500).pan).toBeCloseTo(0);
    expect(heardFrom(me, 0, 1000, 500).near).toBeGreaterThan(heardFrom(me, 0, 1500, 500).near);
    expect(heardFrom({ x: 0, y: 0 }, 0, 1600, 1000).near).toBe(0);
  });
});

describe('what is sent between browsers', () => {
  it('a place and a shot survive the trip', () => {
    const world = duel('minigun');
    const fighter = Object.assign(world.fighters[0]!, { x: 120.4, y: 500, z: 61.7, aim: -1.57, hp: 93, deaths: 2 });
    expect(unpackState(packState(fighter, 3))).toEqual({ x: 120, y: 500, aim: -1.57, hp: 93, deaths: 2, round: 3, z: 62 });
    // A browser that still runs the game from before there was jumping sends no height.
    expect(unpackState('120,500,-157,93,2,3')).toMatchObject({ x: 120, z: 0 });
    const fire = { by: 'a', weapon: 'rpg', x: 120, y: 500, a: -1.57 } as const;
    expect(unpackFire('a', packFire(fire))).toEqual(fire);
    // What is thrown goes the same way, numbered after the weapons.
    for (const weapon of SIDE_IDS) expect(unpackFire('a', packFire({ ...fire, weapon }))).toEqual({ ...fire, weapon });
    expect(packFire({ ...fire, weapon: 'katana' })).toBe('7,120,500,-157');
  });

  it.each([null, 7, '', '1,2,3', '9999,0,0,100,0,1', '10,10,0,-5,0,1', '1,2,3,4,5,x', '1.5,2,3,4,5,6'])('a place of %j is refused', (text) => {
    expect(unpackState(text)).toBeNull();
  });

  it.each([null, '8,10,10,0', '1,9999,10,0', '1,10,10', 'rpg,1,1,1'])('a shot of %j is refused', (text) => {
    expect(unpackFire('a', text)).toBeNull();
  });

  it('a room is read with only the seats that make sense', () => {
    const meta = { host: 'a', mode: '2v1', state: 'play', round: 2 };
    expect(readRoom(meta, { a: { n: 'Ann', t: 0, w: 'sword', s: 'katana' }, b: { n: 5, t: 1, w: 'rpg', s: 'spoon' }, c: { n: 'x', t: 2, w: 'rpg' }, d: { n: 'x', t: 0, w: 'laser' } })).toEqual({
      ...meta,
      // A room from before there were maps, or with a map nobody knows, is on the arena.
      map: 'arena',
      // A seat with nothing to throw, or with something nobody knows, throws grenades.
      p: { a: { n: 'Ann', t: 0, w: 'sword', s: 'katana' }, b: { n: '', t: 1, w: 'rpg', s: 'grenade' } },
    });
    expect(readRoom({ ...meta, map: 'castle' }, {})?.map).toBe('castle');
    expect(readRoom({ ...meta, map: 'moon' }, {})?.map).toBe('arena');
    expect(readRoom(null, null)).toBeNull();
    expect(readRoom({ ...meta, mode: '9v9' }, {})).toBeNull();
  });
});
