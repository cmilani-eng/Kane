import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { chunk } from './horrorKit';
import {
  atWork,
  bearing,
  brainOf,
  canSee,
  cellOf,
  cellsWith,
  closetFront,
  closetPlaces,
  createGame,
  distance,
  doorOpen,
  dread,
  FRIGHTS,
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
  PLAYER_SPEED,
  rage,
  RUN_SPEED,
  seemsFine,
  STORIES,
  stepGame,
  walkLength,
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
      ['static', 6, 1],
      ['inside', 8, 2],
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
      expect(line).toMatch(/^[#.oSMIDWEG]+$/);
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
      expect(createGame(s, seeded()).closets).toHaveLength(s.goal === 'chores' ? 5 : 0);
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

  it('takes a few seconds beside each chore, and the last one wins', () => {
    const game = atHome();
    game.timer = 1000;
    expect(run(game, 5)).toEqual([]);
    game.items.forEach((chore, i) => {
      stand(game, chore);
      expect(run(game, 2.5)).toEqual([]);
      expect(atWork(game)).toBe(chore);
      expect(run(game, 1)).toEqual(i < game.items.length - 1 ? ['item'] : ['item', 'won']);
    });
  });

  it('puts the lights out now and then, lets him in, and sends him away again', () => {
    const game = atHome();
    expect(game.him.here).toBe(false);
    game.timer = 0.05;
    expect(run(game, 0.1)).toEqual(['danger']);
    expect(game.him.here).toBe(true);
    // Hidden, so he has no reason to stay.
    stand(game, middleOf(game.closets[0]!));
    expect(run(game, 25)).toContain('calm');
    expect(game.him.here).toBe(false);
    expect(game.timer).toBeGreaterThan(10);
  });

  it('moves the closets each time, always with one near enough to walk to before he starts', () => {
    const random = seeded(11);
    const rooms = cellsWith(story('inside'), '.SI');
    for (let i = 0; i < 300; i++) {
      const game = createGame(story('inside'), random);
      const before = game.closets;
      stand(game, middleOf(rooms[i % rooms.length]!));
      game.timer = 0;
      run(game, DT);
      expect(game.closets).toHaveLength(5);
      const stayed = game.closets.filter((now) => before.some((was) => was.col === now.col && was.row === now.row));
      expect(stayed.length).toBeLessThanOrEqual(1);
      const steps = game.closets.map((closet) => walkLength(game.story, cellOf(game.player), closetFront(game.story, closet))!);
      expect((Math.min(...steps) * 3) / 3.3).toBeLessThan(game.him.wait);
    }
  });

  it('never leaves a player in a wall when the closet round them goes', () => {
    for (let i = 0; i < 40; i++) {
      const game = atHome(i * 97 + 1);
      const closet = game.closets[i % 5]!;
      const front = closetFront(game.story, closet);
      const [a, b] = [middleOf(closet), middleOf(front)];
      // From right inside to well out of the door.
      const k = (i % 8) / 7;
      stand(game, { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
      game.timer = 0;
      run(game, DT);
      const from = { ...game.player };
      game.player.yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      run(game, 0.2, { ...STILL, ahead: 1 });
      expect(distance(from, game.player)).toBeGreaterThan(0.1);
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

  it('stops the chores while he is inside, and points at a closet instead', () => {
    const game = newGame('inside');
    game.him.wait = 99;
    stand(game, game.items[0]!);
    expect(run(game, 5)).toEqual([]);
    expect(itemsLeft(game)).toBe(5);
    // The arrow leads all the way there, one cell at a time.
    for (let i = 0; i < 40 && !hidden(game); i++) stand(game, nextTarget(game)!);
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

  it('keeps a hidden player safe while they are silent, however often he comes back', () => {
    for (let n = 0; n < 5; n++) {
      const game = atTheDoor(n);
      run(game, 4);
      expect(game.scare).toBeGreaterThan(30);
      expect(run(game, 90)).toEqual([]);
    }
  });

  it('has him find a player who will not keep still in there', () => {
    const game = atTheDoor(0);
    let events: GameEvent[] = [];
    for (let i = 0; i < 30; i++) events = [...events, ...run(game, 0.2, { ...STILL, side: i % 2 ? 1 : -1 })];
    expect(events).toContain('lost');
  });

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
    expect(run(game, 12)).toEqual([]);
    expect(distance(from, game.him)).toBe(0);
    expect(game.scare).toBe(0);
    expect(run(game, 3)).toEqual(['danger']);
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
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual(['won']);
  });

  it('has a different order from one go to the next', () => {
    const orders = [1, 2, 3, 4, 5].map((seed) => newGame('watching', seed * 7919).order.join());
    expect(new Set(orders).size).toBeGreaterThan(1);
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
    expect(first.filter((event) => event !== 'boo' && event !== 'lunge')).toEqual(['item', 'item', 'home']);
    expect(nextTarget(game)).toBe(game.door);
    expect(seemsFine(game)).toBe(true);
    game.fright = null;
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.05)).toEqual(['danger']);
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
  /** In a long room, with one about to start and no brain to change. */
  const about = (kind: Fright): Game => {
    const game = newGame('unknown');
    Object.assign(game, { deck: [kind], untilFright: 0.01 });
    game.him.change = Infinity;
    place(game.player, 11, 13);
    look(game, -Math.PI / 2 - game.player.yaw, 0);
    return game;
  };

  it('come in another order each time, and never stop for long', () => {
    const decks = [1, 2, 3, 4].map((seed) => createGame(story('unknown'), seeded(seed * 7919)).deck.join());
    expect(new Set(decks).size).toBeGreaterThan(1);
    const game = newGame('unknown');
    game.him.change = Infinity;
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
        const now = lunge(game, null);
        if (events.includes('lunge')) expect(now!.hold, kind).toBeGreaterThan(0.4);
        if (now && now.since > now.hold + 0.15) closed = true;
        expect(game.outcome, kind).toBe('playing');
      }
      expect([jumps, closed], kind).toEqual([1, true]);
      expect(game.him.wait, kind).toBeGreaterThan(0.3);
    }
    // And when he has really caught you: a moment in the dark first.
    const lost = newGame('unknown');
    expect(lunge(lost, null)).toBeNull();
    expect(lunge(lost, 0)!.since).toBeLessThan(0);
    expect(lunge(lost, 1)!.since).toBeGreaterThan(0);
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
    game.him.change = 99;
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
    game.him.change = 99;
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
      expect('#oDW').not.toContain(game.story.map[row]![col]!);
    }
  });
});

describe('a watcher', () => {
  const watched = (turn: number): Game => {
    const game = newGame('unknown');
    Object.assign(game.him, { brain: 2, change: 99, stay: 99 });
    place(game.player, 9, 10);
    place(game.him, 14, 10);
    faceHim(game);
    look(game, turn, 0);
    return game;
  };

  it('scares far faster when looked at than when only watching', () => {
    const meter = (turn: number): number => {
      const game = watched(turn);
      run(game, 1);
      return game.scare;
    };
    expect(meter(Math.PI)).toBeGreaterThan(0);
    expect(meter(0)).toBeGreaterThan(meter(Math.PI) * 3);
  });

  it('vanishes when stared at, to somewhere else he can see from', () => {
    const game = watched(0);
    const from = { x: game.him.x, z: game.him.z };
    expect(run(game, 2.7)).toContain('appear');
    expect(distance(from, game.him)).toBeGreaterThan(0);
    expect(distance(game.player, game.him)).toBeGreaterThanOrEqual(5);
    expect(canSee(game.story, game.him, game.player)).toBe(true);
  });

  it('calms down out of his sight', () => {
    const game = watched(0);
    game.scare = 50;
    place(game.him, 1, 1);
    expect(canSee(game.story, game.him, game.player)).toBe(false);
    run(game, 1);
    expect(game.scare).toBeLessThan(46);
  });
});

describe('??? (all of them)', () => {
  it('changes its brain, and waits a moment each time so the change is fair', () => {
    const game = newGame('unknown');
    game.him.change = 0.01;
    const brains = [brainOf(game)];
    for (let i = 0; i < 3; i++) {
      expect(run(game, 0.1)).toContain('change');
      expect(game.him.wait).toBeGreaterThan(1);
      brains.push(brainOf(game));
      Object.assign(game.him, { wait: 0, change: 0.01 });
    }
    expect(brains).toEqual(['hunter', 'statue', 'watcher', 'hunter']);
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
