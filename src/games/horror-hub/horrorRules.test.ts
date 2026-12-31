import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { chunk } from './horrorKit';
import {
  atComputer,
  atWork,
  bearing,
  brainOf,
  canSee,
  cellOf,
  cellsWith,
  closetFront,
  closetInReach,
  closetPlaces,
  COMPUTER,
  createGame,
  distance,
  doorOpen,
  dread,
  FRIGHTS,
  goingHome,
  heightAt,
  hidden,
  isFloor,
  isWall,
  itemsLeft,
  jobs,
  lightsOut,
  look,
  lunge,
  MAX_SCARE,
  middleOf,
  nextTarget,
  onTheClock,
  PLAYER_SPEED,
  rage,
  RUN_SPEED,
  seemsFine,
  SONG,
  STORIES,
  stepGame,
  walkLength,
  type Cell,
  type Fright,
  type Game,
  type GameEvent,
  type MoveInput,
  type Noise,
  type StoryId,
} from './horrorRules';

const DT = 1 / 60;
const STILL: MoveInput = { ahead: 0, side: 0, run: false, crouch: false, halfView: 0.8 };
const story = (id: StoryId) => STORIES.find((s) => s.id === id)!;

/** The same "random" numbers every time. */
function seeded(seed = 1): () => number {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** A game with him already in the building and awake. */
function newGame(id: StoryId, seed = 1): Game {
  const game = createGame(story(id), seeded(seed));
  game.stage = 'danger';
  game.timer = 1000;
  Object.assign(game.him, { wait: 0, here: true });
  return game;
}

function place(p: { x: number; z: number }, col: number, row: number): void {
  Object.assign(p, middleOf({ col, row }));
}

function run(game: Game, seconds: number, input = STILL): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += DT) events.push(...stepGame(game, input, DT));
  return events;
}

const faceHim = (game: Game): void => look(game, -bearing(game.player, game.him), 0);

describe('the stories', () => {
  it('have the ages and scare levels that were asked for', () => {
    expect(STORIES.map((s) => [s.id, s.age, s.level])).toEqual([
      ['static', 10, 1],
      ['inside', 10, 2],
      ['watching', 10, 3],
      ['unknown', 10, 4],
    ]);
  });

  it('each have a goal of their own', () => {
    expect(STORIES.map((s) => s.goal)).toEqual(['escape', 'chores', 'party', 'rush']);
  });

  it.each(STORIES.map((s) => [s.id, s] as const))('%s has a closed map where everything can be reached', (_id, s) => {
    const width = s.map[0]!.length;
    s.map.forEach((line, row) => {
      expect(line).toHaveLength(width);
      for (const col of [0, width - 1]) expect(isWall(s, { col, row })).toBe(true);
      expect(line).toMatch(/^[#.obtSMIDWEGL,^]+$/);
    });
    for (const line of [s.map[0]!, s.map.at(-1)!]) expect(line).toMatch(/^[#W]+$/);
    for (const tile of 'SMD') expect(cellsWith(s, tile)).toHaveLength(1);

    const start = cellsWith(s, 'S')[0]!;
    const door = cellsWith(s, 'D')[0]!;
    expect(cellsWith(s, 'I').length).toBeGreaterThanOrEqual(s.items);
    for (const cell of cellsWith(s, 'IMG')) expect(walkLength(s, start, cell)).not.toBeNull();
    expect(walkLength(s, start, { col: door.col - 1, row: door.row })).not.toBeNull();
    // At the party he is there for all to see. Anywhere else he starts out of sight.
    expect(canSee(s, middleOf(start), middleOf(cellsWith(s, 'M')[0]!))).toBe(s.goal === 'party');
  });

  it('closets and windows have a room on one side only, and only the house has them', () => {
    for (const s of STORIES) {
      expect(createGame(s, seeded()).closets).toHaveLength(s.goal === 'chores' ? 7 : 0);
      expect(cellsWith(s, 'W').length > 0).toBe(s.goal === 'chores');
      for (const { col, row } of [...cellsWith(s, 'W'), ...closetPlaces(s)]) {
        const ways = [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([c, r]) => isFloor(s, { col: col + c!, row: row + r! }));
        expect(ways).toHaveLength(1);
      }
    }
  });
});

describe('walking', () => {
  it('goes the way the player faces, and stops at a wall', () => {
    const game = newGame('inside');
    game.closets = [];
    game.him.wait = 99;
    game.player.yaw = -Math.PI / 2; // facing right
    const from = { ...game.player };
    run(game, 0.5, { ...STILL, ahead: 1 });
    expect(game.player.x).toBeGreaterThan(from.x + 1);
    expect(game.player.z).toBeCloseTo(from.z);
    run(game, 5, { ...STILL, ahead: 1 });
    expect(cellOf(game.player)).toEqual({ col: 3, row: 1 });
    expect(game.player.x).toBeLessThan(4 * 3 - 0.4);
  });

  it('sidesteps to the right of where the player faces', () => {
    const game = newGame('inside');
    game.player.yaw = -Math.PI / 2;
    const z = game.player.z;
    run(game, 0.5, { ...STILL, side: 1 });
    expect(game.player.z).toBeGreaterThan(z + 1);
  });

  it('is no faster on a diagonal', () => {
    const [straight, diagonal] = [{ ahead: 1, side: 0 }, { ahead: 1, side: 1 }].map((move) => {
      const game = newGame('watching');
      place(game.player, 2, 2);
      const from = { ...game.player };
      stepGame(game, { ...STILL, ...move }, DT);
      return distance(from, game.player);
    });
    expect(diagonal).toBeCloseTo(straight!);
  });

  it('is faster at a run, but only where you can run', () => {
    const gone = (id: StoryId, input: Partial<MoveInput>): number => {
      const game = newGame(id);
      const from = { ...game.player };
      stepGame(game, { ...STILL, ahead: 1, ...input }, DT);
      return distance(from, game.player);
    };
    for (const id of ['inside', 'watching'] as const) expect(gone(id, { run: true })).toBeGreaterThan(gone(id, {}) * 1.3);
    expect(gone('static', { run: true })).toBeCloseTo(gone('static', {}));
    expect(gone('unknown', { run: true })).toBeGreaterThan(gone('unknown', {}));
    expect(gone('inside', { crouch: true })).toBeLessThan(gone('inside', {}) * 0.7);
  });

  it('measures a bearing to the right as positive', () => {
    const game = newGame('static');
    game.player.yaw = 0; // facing up the map
    expect(bearing(game.player, { x: game.player.x + 1, z: game.player.z })).toBeCloseTo(Math.PI / 2);
  });
});

describe('Static Man: escape', () => {
  it('is won by reaching the door, which is open from the start', () => {
    const game = newGame('static');
    game.him.wait = Infinity;
    expect(doorOpen(game)).toBe(true);
    expect(nextTarget(game)).toBe(game.door);
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual(['won']);
  });
});

describe("He's Inside: chores", () => {
  const atHome = (seed = 1): Game => createGame(story('inside'), seeded(seed));
  const stand = (game: Game, at: { x: number; z: number }): void => void Object.assign(game.player, { x: at.x, z: at.z });

  /** Stands in the room in front of a closet, looking at it. */
  const before = (game: Game, closet: Cell): void => {
    const [at, from] = [middleOf(closet), middleOf(closetFront(game.story, closet))];
    stand(game, from);
    game.player.yaw = Math.atan2(from.x - at.x, from.z - at.z);
  };
  const press = (game: Game, input: Partial<MoveInput> = {}): GameEvent[] => stepGame(game, { ...STILL, ...input, use: true }, DT);

  it('is won by lasting until morning, wherever he is', () => {
    const game = newGame('inside');
    game.him.wait = 9;
    run(game, 5);
    expect(game.night).toBeCloseTo(5, 1);
    game.night = game.story.night! - 0.5;
    expect(run(game, 1)).toEqual(['won']);
  });

  it('jumps out of nowhere only while the lights are on, never into a closet, and is gone before the lights go', () => {
    const game = atHome(5);
    const seen = new Set<string>();
    let from = 0;
    for (let t = 0; t < 240; t += DT) {
      // Out of his hands in the dark: it is the surprises that are on trial.
      if (game.stage === 'danger') Object.assign(game.him, { wait: 1, memory: 0 });
      const before = game.stage;
      const events = stepGame(game, STILL, DT);
      expect(game.outcome).toBe('playing');
      if (game.fright) {
        seen.add(game.fright.kind);
        expect(game.stage).toBe('calm');
      }
      if (events.includes('lunge')) from = t;
      if (before === 'calm' && game.stage === 'danger') expect(t - from).toBeGreaterThan(1);
      game.scare = 0;
    }
    expect([...seen].sort()).toEqual(['blink', 'dark', 'drop']);

    const safe = atHome(5);
    before(safe, safe.closets[0]!);
    press(safe);
    safe.untilFright = 0;
    run(safe, 3);
    expect([hidden(safe), safe.fright]).toEqual([true, null]);
  });

  it('has no chores: there is only the night to last, and it is 20 minutes long', () => {
    const game = atHome();
    expect(game.items).toEqual([]);
    expect(atWork(game)).toBeNull();
    expect(game.story.night).toBe(20 * 60);
  });

  it('has an upstairs, up stairs with no step in them', () => {
    const s = story('inside');
    const [bottom, top] = [middleOf({ col: 8, row: 11 }), middleOf({ col: 8, row: 21 })];
    expect([heightAt(s, bottom), heightAt(s, top)]).toEqual([0, 3]);
    for (let { x, z } = bottom, was = 0; z < top.z; z += 0.1) {
      const now = heightAt(s, { x, z });
      expect(now - was).toBeGreaterThanOrEqual(0);
      expect(now - was).toBeLessThan(0.06);
      was = now;
    }
    const up = (cells: readonly Cell[]): number => cells.filter((cell) => heightAt(s, middleOf(closetFront(s, cell))) === 3).length;
    expect(up(closetPlaces(s))).toBeGreaterThan(5);
    expect(up(cellsWith(s, 'W'))).toBeGreaterThan(5);
    expect(cellsWith(s, 'I').filter((cell) => heightAt(s, middleOf(cell)) === 3).length).toBeGreaterThan(2);
    for (const other of STORIES.filter(({ id }) => id !== 'inside')) expect(heightAt(other, middleOf({ col: 3, row: 3 }))).toBe(0);
  });

  it('gets you into a closet and out again at the press of a button, and only there', () => {
    const game = atHome();
    Object.assign(game, { timer: 1000, untilFright: Infinity });
    for (const closet of game.closets) {
      before(game, closet);
      // Walking does not get you in.
      run(game, 2, { ...STILL, ahead: 1 });
      expect(hidden(game)).toBe(false);
      expect(closetInReach(game)).toEqual(closet);
      game.player.yaw += Math.PI;
      expect(press(game)).toEqual([]);
      game.player.yaw += Math.PI;
      expect(press(game)).toEqual(['hid']);
      expect(cellOf(game.player)).toEqual(closet);
      // Looking out, and going nowhere.
      expect(Math.abs(bearing(game.player, middleOf(closetFront(game.story, closet))))).toBeLessThan(0.01);
      const { x, z } = game.player;
      run(game, 1, { ...STILL, ahead: 1, side: 1, run: true });
      expect(game.player).toMatchObject({ x, z });
      expect(game.noise).toBe('silent');
      expect(press(game)).toEqual(['out']);
      expect(cellOf(game.player)).toEqual(closetFront(game.story, closet));
      const from = { ...game.player };
      run(game, 0.3, { ...STILL, ahead: 1 });
      expect(distance(from, game.player)).toBeGreaterThan(0.5);
    }
    stand(game, middleOf({ col: 8, row: 14 }));
    expect(press(game)).toEqual([]);
  });

  /** He has seen you, and you get into a closet with him right behind you. */
  const sawYou = (): Game => {
    const game = newGame('inside');
    before(game, game.closets[0]!);
    Object.assign(game.him, middleOf(cellsWith(game.story, 'M')[0]!), { memory: 3 });
    expect(press(game)).toEqual(['hid', 'opens']);
    expect(rage(game)).toBe(1);
    return game;
  };

  it('has him open a closet he saw you get into', () => {
    const game = sawYou();
    game.timer = 5;
    expect(run(game, 40)).toEqual(['lost']);
    expect(hidden(game)).toBe(true);
  });

  it('lets you get out of it before he is there', () => {
    const game = sawYou();
    run(game, 0.5);
    expect(press(game)).toContain('out');
    expect(game.him.opens).toBe(false);
  });

  it('does not let you sit out the night in one closet', () => {
    const game = atHome();
    before(game, game.closets[0]!);
    press(game);
    game.timer = 0;
    expect(run(game, 0.1)).toEqual(['danger', 'opens']);
    expect(run(game, 60)).toContain('lost');
  });

  it('puts the lights out now and then, lets him in, and sends him away again', () => {
    const game = atHome();
    expect(game.him.here).toBe(false);
    game.timer = 0.05;
    expect(run(game, 0.1)).toEqual(['danger']);
    expect(game.him.here).toBe(true);
    // Hidden, so he has no reason to stay.
    before(game, game.closets[0]!);
    expect(press(game)).toEqual(['hid']);
    expect(run(game, 25)).toContain('calm');
    expect(game.him.here).toBe(false);
    expect(game.timer).toBeGreaterThan(10);
  });

  it('moves the closets each time, always with one near enough to walk to before he starts', () => {
    const random = seeded(11);
    const rooms = cellsWith(story('inside'), '.SI');
    for (let i = 0; i < 300; i++) {
      const game = createGame(story('inside'), random);
      const old = game.closets;
      stand(game, middleOf(rooms[i % rooms.length]!));
      game.timer = 0;
      run(game, DT);
      expect(game.closets).toHaveLength(7);
      const stayed = game.closets.filter((now) => old.some((was) => was.col === now.col && was.row === now.row));
      expect(stayed.length).toBeLessThanOrEqual(1);
      const steps = game.closets.map((closet) => walkLength(game.story, cellOf(game.player), closetFront(game.story, closet))!);
      expect((Math.min(...steps) * 3) / 3.3).toBeLessThan(game.him.wait);
    }
  });

  it('has him climb in out of sight, and not on top of the player', () => {
    for (const room of cellsWith(story('inside'), '.SIM')) {
      const game = atHome();
      stand(game, middleOf(room));
      game.timer = 0;
      run(game, DT);
      expect(canSee(game.story, game.him, game.player)).toBe(false);
      expect(walkLength(game.story, cellOf(game.him), cellOf(game.player))!).toBeGreaterThanOrEqual(5);
    }
  });

  it('points at a closet while he is inside', () => {
    const game = newGame('inside');
    game.him.wait = 99;
    expect(run(game, 5)).toEqual([]);
    // The arrow leads all the way there, one cell at a time.
    for (let i = 0; i < 60 && !hidden(game); i++) stand(game, nextTarget(game)!);
    expect(hidden(game)).toBe(true);
    expect(nextTarget(game)).toBeNull();
  });

  /** Hidden, with him listening at the door. */
  const atTheDoor = (n: number): Game => {
    const game = newGame('inside');
    const front = closetFront(game.story, game.closets[n]!);
    stand(game, middleOf(game.closets[n]!));
    Object.assign(game.him, middleOf(front), { goal: front, heard: true });
    expect(hidden(game)).toBe(true);
    return game;
  };

  it('keeps a hidden player safe if he did not see them hide, however often he comes back', () => {
    for (let n = 0; n < 7; n++) {
      const game = atTheDoor(n);
      run(game, 4);
      expect(game.scare).toBeGreaterThan(30);
      // He may well beat on the doors, but he does not open them.
      expect(run(game, 90).filter((event) => event !== 'knock')).toEqual([]);
    }
    // Eleven minutes of the game: more than the usual 5 s on a busy machine.
  }, 20000);

  it('is silent standing still, quiet crouching, hearable walking and loud running', () => {
    const game = newGame('inside');
    game.him.wait = 99;
    const noise = (input: Partial<MoveInput>): Noise => {
      place(game.player, 5, 5);
      stepGame(game, { ...STILL, ...input }, DT);
      return game.noise;
    };
    expect(noise({})).toBe('silent');
    expect(noise({ crouch: true })).toBe('silent');
    expect(noise({ ahead: 1, crouch: true })).toBe('quiet');
    expect(noise({ ahead: 1 })).toBe('hearable');
    expect(noise({ ahead: 1, run: true })).toBe('loud');
  });

  it('brings him to a loud noise from anywhere, and to a quiet one only from very near', () => {
    const heard = (input: Partial<MoveInput>, col: number): boolean => {
      const game = newGame('inside');
      place(game.player, 5, 5);
      place(game.him, col, 11);
      return run(game, DT, { ...STILL, ahead: 1, ...input }).includes('heard');
    };
    expect(heard({ run: true }, 14)).toBe(true);
    expect(heard({}, 14)).toBe(false);
    expect(heard({ crouch: true }, 5)).toBe(false);
    const game = newGame('inside');
    place(game.player, 5, 5);
    place(game.him, 14, 11);
    run(game, 0.1, { ...STILL, ahead: 1, run: true });
    const before = walkLength(game.story, cellOf(game.him), cellOf(game.player))!;
    run(game, 4);
    expect(walkLength(game.story, cellOf(game.him), cellOf(game.player))!).toBeLessThan(before - 2);
  });

  it('catches a player who does not hide', () => {
    const game = newGame('inside');
    place(game.player, 5, 5);
    place(game.him, 6, 5);
    expect(run(game, 12)).toContain('lost');
  });
});

describe("He's Watching: the party", () => {
  it('starts calm, with him standing there looking', () => {
    const game = createGame(story('watching'), seeded());
    const from = { x: game.him.x, z: game.him.z };
    place(game.player, 5, 3);
    expect(run(game, 4.9)).toEqual([]);
    expect(distance(from, game.him)).toBe(0);
    expect(game.scare).toBe(0);
    expect(run(game, 17.2)).toEqual(['omen', 'omen', 'danger']);
  });

  it('has him catch every guest first, and only then come for the player', () => {
    const game = newGame('watching');
    place(game.player, 15, 11);
    game.player.z -= 6;
    const events = run(game, 60).filter((event) => event === 'guest' || event === 'yours');
    expect(events).toEqual(['guest', 'guest', 'guest', 'guest', 'yours']);
    expect(game.him.after).toBeGreaterThan(0);
  });

  it('makes him faster than a walk, but never as fast as a run', () => {
    expect(story('watching').run).toBeGreaterThan(PLAYER_SPEED);
    expect(story('watching').run + 0.008 * 90).toBeLessThan(RUN_SPEED);
  });

  it('opens the door for the levers in the right order only', () => {
    const game = newGame('watching', 5);
    game.him.wait = Infinity;
    const lever = (kind: number) => game.items.find((item) => item.kind === kind)!;
    const pull = (kind: number): GameEvent[] => {
      place(game.player, 1, 1);
      run(game, 0.05);
      const { x, z } = lever(kind);
      Object.assign(game.player, { x, z });
      return run(game, 0.2);
    };
    const [a, b, c, d] = game.order as [number, number, number, number];
    expect(pull(a)).toEqual(['item']);
    expect(pull(c)).toEqual(['wrong']);
    expect(itemsLeft(game)).toBe(4);
    expect([pull(a), pull(b), pull(c)]).toEqual([['item'], ['item'], ['item']]);
    expect(nextTarget(game)).toBeNull();
    expect(pull(d)).toEqual(['door']);
    expect(nextTarget(game)).toBe(game.door);
    // It is not the way out yet: there is a room behind it.
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual(['locked']);
  });

  it('has a different order from one go to the next', () => {
    const orders = [1, 2, 3, 4, 5].map((seed) => newGame('watching', seed * 7919).order.join());
    expect(new Set(orders).size).toBeGreaterThan(1);
  });
});

describe("He's Watching: what is wrong with him", () => {
  it('has everybody stop and stare now and then, while it is still a party', () => {
    const game = createGame(story('watching'), seeded());
    const events = run(game, 21.5);
    expect(events).toEqual(['omen', 'omen']);
    expect([game.stage, game.outcome, game.him.here]).toEqual(['calm', 'playing', true]);
  });

  it('brings him nearer behind your back, but not while you look, and never within reach', () => {
    const game = createGame(story('watching'), seeded());
    place(game.player, 5, 1);
    game.him.wait = 0;
    game.untilFright = 1000;
    const from = distance(game.him, game.player);
    faceHim(game);
    run(game, 3);
    expect(distance(game.him, game.player)).toBe(from);
    look(game, Math.PI, 0);
    run(game, 12);
    expect(distance(game.him, game.player)).toBeLessThan(2.45);
    expect(distance(game.him, game.player)).toBeGreaterThan(2.3);
  });

  it('jumps out only once he is after you, and lets you go again', () => {
    const game = newGame('watching');
    // Nobody left but you, somewhere he would need a while to reach.
    for (const guest of game.guests) guest.caught = true;
    const seen = new Set<string>();
    for (let t = 0; t < 120; t += DT) {
      // Kept out of his hands: it is the surprises that are on trial.
      if (!game.fright && distance(game.him, game.player) < 3) place(game.him, 15, 9);
      const events = stepGame(game, STILL, DT);
      expect(game.outcome).toBe('playing');
      if (events.includes('omen')) seen.add(game.fright!.kind);
      if (events.includes('boo')) expect(distance(game.him, game.player)).toBeLessThan(2.6);
      game.scare = 0;
    }
    expect([...seen].sort()).toEqual(['dark', 'drop', 'gone']);
  });

  it('is as sudden in the maze: he is there in front of you, and then round some corner', () => {
    const game = newGame('static');
    const seen = new Set<string>();
    for (let t = 0; t < 150; t += DT) {
      if (!game.fright && distance(game.him, game.player) < 3) game.him.stare = 1;
      const events = stepGame(game, STILL, DT);
      expect(game.outcome).toBe('playing');
      if (game.fright) seen.add(game.fright.kind);
      if (events.includes('boo')) expect(Math.abs(bearing(game.player, game.him))).toBeLessThan(1);
      game.scare = 0;
    }
    expect([...seen].sort()).toEqual(['blink', 'dark', 'drop']);
  });

  it('has the balloons come after you, until you look round', () => {
    const game = newGame('watching');
    game.him.wait = Infinity;
    place(game.player, 2, 5);
    const [guest] = game.guests;
    guest!.caught = true;
    place(guest!, 7, 5);
    look(game, -bearing(game.player, guest!), 0);
    run(game, 2);
    expect(distance(guest!, game.player)).toBe(15);
    look(game, Math.PI, 0);
    run(game, 20);
    expect(distance(guest!, game.player)).toBeLessThan(2.5);
    expect(game.outcome).toBe('playing');
  });
});

describe("He's Watching: the locked room", () => {
  const locked = (seed = 5): Game => {
    const game = newGame('watching', seed);
    game.him.wait = Infinity;
    for (const item of jobs(game)) item.got = true;
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.01)).toEqual(['locked']);
    return game;
  };
  const spot = (game: Game, find: (item: Game['items'][number]) => boolean) => jobs(game).find(find)!;
  /** Stands in front of something, a step into the room from it, and looks at it. */
  const goTo = (game: Game, { x, z }: { x: number; z: number }): void => {
    const middle = { x: 57, z: 33 };
    const far = Math.hypot(middle.x - x, middle.z - z);
    Object.assign(game.player, { x: x + ((middle.x - x) / far) * 0.9, z: z + ((middle.z - z) / far) * 0.9 });
    look(game, -bearing(game.player, { x, z }), 0);
  };
  const type = (game: Game, digits: readonly number[]): GameEvent[] => digits.flatMap((digit) => stepGame(game, { ...STILL, digit }, DT)).filter((event) => event !== 'knock');
  const answer = (game: Game): number[] => game.asked.map((sign) => game.code[sign]!);

  it('gives you 1:50, with nothing to do until you walk up to something', () => {
    const game = locked();
    expect(game.timer).toBeCloseTo(110, 0);
    expect([onTheClock(game), doorOpen(game), nextTarget(game), atWork(game), atComputer(game)]).toEqual([true, false, null, null, false]);
    expect(isFloor(game.story, cellOf(game.player))).toBe(true);
    expect(jobs(game)).toHaveLength(6);
  });

  it('can be walked all round, to everything in it and out of the door', () => {
    const game = locked();
    for (const to of [...jobs(game), { ...game.door, kind: -1 }]) {
      game.him.wait = Infinity;
      for (let t = 0; t < 6 && distance(game.player, to) > (to.kind < 0 ? 2.4 : 1.2); t += DT) {
        look(game, -bearing(game.player, to), 0);
        // Round whatever is in the way.
        stepGame(game, { ...STILL, ahead: 1, side: Math.sin(t * 2) * 0.6 }, DT);
      }
      expect(distance(game.player, to)).toBeLessThan(to.kind < 0 ? 2.41 : 1.21);
    }
  });

  it('has a note for every sign, and one place with nothing in it but trouble', () => {
    const game = locked();
    game.him.wait = 1000;
    const found: GameEvent[] = [];
    for (const item of jobs(game).filter(({ kind }) => kind !== COMPUTER)) {
      goTo(game, item);
      expect(atWork(game)).toBe(item);
      const events = run(game, 2.7);
      const third = item.note !== undefined && found.filter((event) => event === 'item').length === 2;
      expect(events).toEqual(item.note === undefined ? ['empty', 'knock'] : third ? ['item', 'omen'] : ['item']);
      found.push(...events);
      if (third) {
        // He was in there with you. Then he never was.
        expect(lightsOut(game)).toBe(true);
        expect(run(game, 5)).toEqual(['boo', 'lunge']);
        expect([game.outcome, game.him.here, isWall(game.story, cellOf(game.him))]).toEqual(['playing', false, true]);
      }
      game.him.wait = 1000;
    }
    expect(found.filter((event) => event === 'item')).toHaveLength(4);
    expect(jobs(game).flatMap(({ note }) => note ?? []).sort()).toEqual([0, 1, 2, 3]);
    expect(doorOpen(game)).toBe(false);
  });

  it('opens for the code only, typed at the computer in the order it wants', () => {
    const game = locked();
    const right = answer(game);
    expect(type(game, right)).toEqual([]);
    expect(game.typed).toEqual([]);
    goTo(game, spot(game, ({ kind }) => kind === COMPUTER));
    expect(atComputer(game)).toBe(true);
    type(game, [right[0]!, 5, -1]);
    expect(game.typed).toEqual([right[0]]);
    expect(type(game, right.slice(1))).toEqual(['door']);
    expect(nextTarget(game)).toBe(game.door);
    // The clock has stopped, and it is won by walking out.
    const left = game.timer;
    expect(run(game, 3)).not.toContain('won');
    expect(game.timer).toBe(left);
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.01)).toEqual(['won']);
  });

  it('takes ten seconds for a wrong code, and he comes to look', () => {
    const game = locked();
    goTo(game, spot(game, ({ kind }) => kind === COMPUTER));
    const left = game.timer;
    const wrong = answer(game).map((digit) => (digit + 1) % 10);
    expect(type(game, wrong)).toEqual(['denied']);
    expect(left - game.timer).toBeCloseTo(10, 0);
    expect([game.typed, game.him.here]).toEqual([[], true]);
  });

  it('ends when the time does, and not before, however often he looks in', () => {
    const game = locked();
    game.him.wait = 7;
    const events = run(game, 109);
    expect(events).not.toContain('lost');
    expect(events.filter((event) => event === 'knock').length).toBeGreaterThan(5);
    expect(run(game, 2)).toContain('lost');
  });

  it('has another code from one go to the next, in other places', () => {
    const games = [1, 2, 3, 4, 5].map((seed) => locked(seed * 7919));
    expect(new Set(games.map((game) => answer(game).join())).size).toBe(5);
    expect(new Set(games.map((game) => jobs(game).map(({ kind }) => kind).join())).size).toBeGreaterThan(2);
  });
});

describe('???: the rush', () => {
  const finish = (game: Game): GameEvent[] =>
    jobs(game)
      .filter((job) => !job.got)
      .flatMap((job) => {
        Object.assign(game.player, { x: job.x, z: job.z });
        return run(game, 1.6);
      });

  /** Only what happens to the jobs, the building and him: his surprises have tests of their own. */
  const calmly = (game: Game): Game => Object.assign(game, { untilFright: Infinity });

  it('is all easy until you may go home, and then a race that ends where it began', () => {
    const game = calmly(createGame(story('unknown'), () => 0.99));
    expect(run(game, 60)).toEqual([]);
    expect([game.him.here, itemsLeft(game)]).toEqual([false, 3]);
    // Something is in the room for a moment, the first time.
    const first = finish(game);
    expect(first.filter((event) => event !== 'boo' && event !== 'lunge' && event !== 'whisper')).toEqual(['item', 'item', 'home']);
    expect(nextTarget(game)).toBe(game.door);
    expect(seemsFine(game)).toBe(true);
    game.fright = null;
    // It sings you home, and nothing happens before it breaks off, not even at the door.
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, SONG.cut - goingHome(game)!)).toEqual([]);
    expect(goingHome(game)).toBeCloseTo(SONG.cut, 1);
    expect(run(game, SONG.dark - SONG.cut + 0.05)).toEqual(['danger']);
    expect(goingHome(game)).toBeNull();
    expect(itemsLeft(game)).toBe(5);
    expect(nextTarget(game)).toBeNull();

    Object.assign(game, { fright: null, untilFright: Infinity });
    game.him.wait = Infinity;
    const lie = game.door;
    const events = finish(game);
    expect(events).toContain('door');
    game.timer = 5;
    Object.assign(game.player, { x: lie.x - 2, z: lie.z });
    events.push(...run(game, FRIGHTS.door[1] + 0.05));
    expect(events.filter((event) => event === 'boo' || event === 'trap')).toEqual(['boo', 'trap']);
    expect(game.door).not.toEqual(lie);
    expect(nextTarget(game)).toBe(game.door);
    expect(game.outcome).toBe('playing');
    game.fright = null;
    Object.assign(game.player, { x: game.door.x + 2, z: game.door.z });
    expect(run(game, 0.1)).toContain('won');
  });

  it('is lost when the clock runs out', () => {
    const game = newGame('unknown');
    Object.assign(game, { timer: 1 });
    game.him.wait = Infinity;
    expect(run(game, 1.5)).toEqual(['lost']);
  });
});

describe('???: the surprises', () => {
  /** In a long room, with one about to start. */
  const about = (kind: Fright): Game => {
    const game = newGame('unknown');
    Object.assign(game, { deck: [kind], untilFright: 0.01 });
    place(game.player, 11, 13);
    look(game, -Math.PI / 2 - game.player.yaw, 0);
    return game;
  };

  it('come in another order each time, and never stop for long', () => {
    const decks = [1, 2, 3, 4].map((seed) => createGame(story('unknown'), seeded(seed * 7919)).deck.join());
    expect(new Set(decks).size).toBeGreaterThan(1);
    const game = newGame('unknown');
    let shown = 0;
    for (let i = 0; i < 60 * 60; i++) {
      Object.assign(game, { scare: 0, outcome: 'playing' });
      shown += stepGame(game, STILL, DT).filter((event) => event === 'boo').length;
    }
    expect(shown).toBeGreaterThan(2);
  });

  it('put him right in front of you, where he can do nothing yet', () => {
    for (const kind of ['burst', 'drop', 'dark', 'fine'] as const) {
      const game = about(kind);
      game.scare = 84;
      const [before, stays] = FRIGHTS[kind];
      run(game, before + 0.1);
      expect(game.fright, kind).toMatchObject({ kind, shown: true });
      expect(distance(game.player, game.him), kind).toBeLessThan(2.6);
      expect(Math.abs(bearing(game.player, game.him)), kind).toBeLessThan(0.8);
      expect(game.scare, kind).toBeLessThan(MAX_SCARE);
      run(game, stays - 0.3);
      expect(game.outcome, kind).toBe('playing');
    }
  });

  it('let you get away: he is somewhere else after it, or far enough to run from', () => {
    for (const kind of ['burst', 'drop', 'dark'] as const) {
      const game = about(kind);
      run(game, FRIGHTS[kind][0] + FRIGHTS[kind][1] + 0.1);
      expect(game.fright, kind).toBeNull();
      expect(game.him.wait, kind).toBeGreaterThan(0.5);
      expect(distance(game.player, game.him), kind).toBeGreaterThan(4);
    }
    const game = about('fine');
    expect(run(game, FRIGHTS.fine[0] + FRIGHTS.fine[1] + 0.05)).toContain('spotted');
    expect(game.him.memory).toBeGreaterThan(0);
  });

  it('end with him going for your face, once, and his mouth closing before he has gone', () => {
    for (const kind of ['burst', 'drop', 'dark', 'fine'] as const) {
      const game = about(kind);
      const [before, stays] = FRIGHTS[kind];
      let [jumps, closed] = [0, false];
      for (let t = 0; t < before + stays + 0.1; t += DT) {
        const events = stepGame(game, STILL, DT);
        jumps += events.filter((event) => event === 'lunge').length;
        const now = lunge(game);
        if (events.includes('lunge')) expect(now!.hold, kind).toBeGreaterThan(0.4);
        if (now && now.since > now.hold + 0.15) closed = true;
        expect(game.outcome, kind).toBe('playing');
      }
      expect([jumps, closed], kind).toEqual([1, true]);
      expect(game.him.wait, kind).toBeGreaterThan(0.3);
    }
  });

  it('make you look, even with your nose to a wall', () => {
    for (const kind of ['blink', 'burst', 'drop', 'dark'] as const) {
      const game = about(kind);
      if (kind === 'blink') Object.assign(game, { stage: 'calm', fright: { kind, for: 0, shown: false } });
      // Up against the near end wall of the room.
      look(game, Math.PI, 0);
      place(game.player, 1, 13);
      const events = run(game, FRIGHTS[kind][0] + 3.1);
      expect(events, kind).toContain('boo');
      expect(Math.abs(bearing(game.player, game.him)), kind).toBeLessThan(0.5);
      run(game, 1.5);
      expect(game.fright, kind).toBeNull();
    }
  });

  it('can be nothing at all', () => {
    const game = about('rumble');
    expect(run(game, 2)).toEqual(['omen']);
    expect(game.fright).toBeNull();
  });

  it('lie: all is well again, and the clock waits with you', () => {
    const game = about('fine');
    run(game, 0.1);
    const before = game.timer;
    expect(seemsFine(game)).toBe(true);
    run(game, 3);
    expect(game.timer).toBe(before);
    expect(game.him.here).toBe(false);
    run(game, 2);
    expect(seemsFine(game)).toBe(false);
  });

  it('put out every light, before the danger as well', () => {
    const game = about('dark');
    run(game, 0.1);
    expect(lightsOut(game)).toBe(true);
    run(game, 3);
    expect(lightsOut(game)).toBe(false);

    const calm = createGame(story('unknown'), seeded());
    const [job] = jobs(calm);
    Object.assign(calm.player, { x: job!.x, z: job!.z });
    expect(dread(calm)).toBe(0);
    run(calm, 1.6);
    expect(dread(calm)).toBeGreaterThan(0);
    expect(calm.fright?.kind).toBe('blink');
    expect(calm.outcome).toBe('playing');
  });

  it('leave the last run for the door alone', () => {
    const game = about('burst');
    for (const job of jobs(game)) job.got = true;
    game.door = middleOf(cellsWith(game.story, 'E')[0]!);
    game.him.wait = 0;
    expect(run(game, 5)).not.toContain('omen');
  });
});

describe('a statue', () => {
  const corridor = (): Game => {
    const game = newGame('static');
    place(game.player, 5, 5);
    place(game.him, 7, 5);
    return game;
  };

  it('stands still while looked at, and walks up when not', () => {
    const game = corridor();
    faceHim(game);
    const from = { x: game.him.x, z: game.him.z };
    run(game, 1);
    expect(distance(from, game.him)).toBe(0);

    look(game, Math.PI, 0);
    const before = distance(game.player, game.him);
    run(game, 1.5);
    expect(distance(game.player, game.him)).toBeLessThan(before - 1);
  });

  it('catches a player who never looks', () => {
    const game = corridor();
    faceHim(game);
    look(game, Math.PI, 0);
    expect(run(game, 10)).toContain('lost');
    expect(game.scare).toBe(MAX_SCARE);
  });

  it('gives the player a shock when they look round and he is closer, but not for a glance away', () => {
    const game = corridor();
    faceHim(game);
    run(game, 0.5);
    look(game, Math.PI, 0);
    run(game, 0.4);
    faceHim(game);
    expect(run(game, 0.1)).toEqual([]);
    const before = rage(game);
    look(game, Math.PI, 0);
    run(game, 1.4);
    faceHim(game);
    expect(run(game, 0.1)).toEqual(['seen']);
    expect(rage(game)).toBeGreaterThan(before);
  });

  it('cannot touch a player who squeezes past without looking away', () => {
    const game = corridor();
    Object.assign(game.him, { x: game.player.x + 0.7, z: game.player.z });
    faceHim(game);
    expect(run(game, 1)).toEqual([]);
    look(game, Math.PI, 0);
    expect(run(game, 0.5)).toEqual([]);
    expect(run(game, 0.3)).toEqual(['lost']);
  });

  it('steps out of a screen round a corner when he is left behind', () => {
    const game = newGame('static', 3);
    place(game.player, 17, 13);
    place(game.him, 3, 3);
    expect(run(game, 8.2)).toContain('appear');
    const steps = walkLength(game.story, cellOf(game.him), cellOf(game.player))!;
    expect(steps).toBeLessThanOrEqual(8);
    expect(steps).toBeGreaterThan(2);
  });

  it('is slow enough for a child to walk away from', () => {
    expect(story('static').run).toBeLessThan(2.4);
  });
});

describe('a hunter', () => {
  it('runs at a player he sees, but slower than they can', () => {
    const game = newGame('unknown');
    place(game.player, 9, 10);
    place(game.him, 14, 10);
    const before = distance(game.player, game.him);
    expect(run(game, 1)).toEqual(['spotted']);
    const gained = before - distance(game.player, game.him);
    expect(gained).toBeGreaterThan(2);
    expect(gained).toBeLessThan(RUN_SPEED);
  });

  it('gives up a while after losing sight of the player', () => {
    const game = newGame('unknown');
    game.him.memory = 3;
    run(game, 3.2);
    expect(game.him.memory).toBeLessThanOrEqual(0);
    expect(game.him.goal).not.toBeNull();
  });

  it('never walks through a wall or furniture', () => {
    const game = newGame('inside', 42);
    for (let i = 0; i < 60 * 60; i++) {
      game.outcome = 'playing';
      game.scare = 0;
      stepGame(game, STILL, DT);
      const { col, row } = cellOf(game.him);
      expect('#obtDW').not.toContain(game.story.map[row]![col]!);
    }
  });
});

describe('the creature of ???', () => {
  it('only hunts: looking at him neither stops him nor makes him vanish', () => {
    const game = Object.assign(newGame('unknown'), { untilFright: Infinity });
    expect(brainOf(game)).toBe('hunter');
    place(game.player, 9, 10);
    place(game.him, 14, 10);
    const before = distance(game.player, game.him);
    const events: GameEvent[] = [];
    for (let t = 0; t < 1.5; t += DT) {
      faceHim(game);
      events.push(...stepGame(game, STILL, DT));
    }
    expect(events).toEqual(['spotted']);
    expect(distance(game.player, game.him)).toBeLessThan(before - 3);
  });

  it('whispers whenever a finished job makes him jump out, and at no other time', () => {
    const jumps = (kind: Fright, job: boolean): GameEvent[] => {
      const game = newGame('unknown');
      Object.assign(game, { deck: [kind], untilFright: Infinity });
      place(game.player, 11, 13);
      look(game, -Math.PI / 2 - game.player.yaw, 0);
      if (job) {
        // A machine that bites, right where the player stands.
        const [machine] = jobs(game);
        Object.assign(machine!, { x: game.player.x, z: game.player.z, work: 99 });
        Object.assign(game, { random: () => 0 });
      } else game.untilFright = 0.01;
      return run(game, 0.6 + FRIGHTS[kind][0] + FRIGHTS[kind][1] + 0.1).filter((event) => event === 'boo' || event === 'whisper');
    };
    for (const kind of ['burst', 'drop', 'dark', 'fine'] as const) {
      expect(jumps(kind, true), kind).toEqual(['boo', 'whisper']);
      expect(jumps(kind, false), kind).toEqual(['boo']);
    }
    // One that is only a noise under the floor has nobody in it to whisper.
    expect(jumps('rumble', true)).toEqual([]);
    // The little jobs at the start, where he is only there for a moment.
    const calm = createGame(story('unknown'), seeded());
    const [job] = jobs(calm);
    Object.assign(calm.player, { x: job!.x, z: job!.z });
    expect(run(calm, 6)).toEqual(['item', 'boo', 'lunge', 'whisper']);
    // It says something else after the second of them, and nothing after the last.
    const next = (): GameEvent[] => {
      const { x, z } = jobs(calm).find((one) => !one.got)!;
      Object.assign(calm.player, { x, z });
      return run(calm, 6);
    };
    expect(next()).toEqual(['item', 'boo', 'lunge', 'sleep']);
    expect(next()).toEqual(['home']);
  });
});

it('nobody moves during the head start, and nothing moves after the end', () => {
  const game = createGame(story('static'), seeded());
  const from = { x: game.him.x, z: game.him.z };
  run(game, 4);
  expect(distance(from, game.him)).toBe(0);
  game.outcome = 'lost';
  const at = { ...game.player };
  expect(run(game, 1, { ...STILL, ahead: 1 })).toEqual([]);
  expect(game.player).toEqual(at);
});

type Bone = { name: string; translation?: [number, number, number] };
const bonesIn = (path: string): Bone[] => {
  const file = readFileSync(new URL(path, import.meta.url));
  return (JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as { nodes: Bone[] }).nodes;
};

describe('the creature of the last story', () => {
  it('has twelve eyes, four legs and a round mouth', () => {
    const nodes = bonesIn('./unknown/body.glb');
    const count = (pattern: RegExp): number => nodes.filter(({ name }) => pattern.test(name)).length;
    expect([count(/^eye\d+$/), count(/^(hand|foot)[LR]$/), count(/^lip\d$/)]).toEqual([12, 4, 8]);
  });
});

describe('the sculpted people', () => {
  const limbs = ['arm', 'fore', 'hand', 'thigh', 'shin'].flatMap((name) => [`${name}R`, `${name}L`]);
  // How high the back starts, and where the head sits on it: horrorCast.ts moves both from there.
  it.each([
    ['./static/body.glb', 1.18, [0, 1.2, 0.12], ['suit', 'horn']],
    ['./inside/body.glb', 0.98, [0, 1.02, 0.34], ['suit', 'horn', 'face', 'jaw', 'eye0', 'eye1']],
    ['./watching/body.glb', 1.12, [0, 1.18, 0.1], ['suit', 'horn', 'face', 'jaw', 'eye0', 'eye1']],
    ['./watching/guest.glb', 0.92, [0, 0.5, 0.02], ['guest']],
  ] as const)('%s has everything that moves', (path, back, neck, parts) => {
    const nodes = bonesIn(path);
    const names = nodes.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining([...limbs, ...parts]));
    const at = (name: string): readonly number[] => nodes.find((node) => node.name === name)!.translation!;
    expect(at('spine')[1]).toBeCloseTo(back);
    neck.forEach((value, i) => expect(at('head')[i]).toBeCloseTo(value));
  });
});

it('a box with worn edges is the size it was asked for and shows its outside', () => {
  const made = chunk(1, 0.5, 0.2);
  made.computeBoundingBox();
  expect(made.boundingBox!.max.toArray().map((v) => Math.round(v * 1000) / 1000)).toEqual([0.5, 0.25, 0.1]);
  const [at, index] = [made.getAttribute('position'), made.index!.array];
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(at, index[i + k]!)) as [Vector3, Vector3, Vector3];
    volume += a.dot(b.cross(c)) / 6;
  }
  // Inside out it would be below 0, and with a side missing far too small.
  expect(volume).toBeGreaterThan(0.098);
  expect(volume).toBeLessThan(0.1);
});
