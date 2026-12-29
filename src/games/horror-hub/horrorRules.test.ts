import { describe, expect, it } from 'vitest';
import {
  atWork,
  bearing,
  brainOf,
  canSee,
  cellOf,
  cellsWith,
  closetFront,
  createGame,
  distance,
  doorOpen,
  hidden,
  isFloor,
  isWall,
  itemsLeft,
  jobs,
  look,
  MAX_SCARE,
  middleOf,
  nextTarget,
  rage,
  STORIES,
  stepGame,
  walkLength,
  type Game,
  type GameEvent,
  type MoveInput,
  type StoryId,
} from './horrorRules';

const DT = 1 / 60;
const STILL: MoveInput = { ahead: 0, side: 0, halfView: 0.8 };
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
      expect(line).toMatch(/^[#.oSMIDCG]+$/);
    });
    for (const line of [s.map[0]!, s.map.at(-1)!]) expect(line).toMatch(/^#+$/);
    for (const tile of 'SMD') expect(cellsWith(s, tile)).toHaveLength(1);

    const start = cellsWith(s, 'S')[0]!;
    const door = cellsWith(s, 'D')[0]!;
    expect(cellsWith(s, 'I').length).toBeGreaterThanOrEqual(s.items);
    for (const cell of cellsWith(s, 'IMCG')) expect(walkLength(s, start, cell)).not.toBeNull();
    expect(walkLength(s, start, { col: door.col - 1, row: door.row })).not.toBeNull();
    // At the party he is there for all to see. Anywhere else he starts out of sight.
    expect(canSee(s, middleOf(start), middleOf(cellsWith(s, 'M')[0]!))).toBe(s.goal === 'party');
  });

  it('closets have one way in, and only the house has them', () => {
    for (const s of STORIES) {
      const closets = cellsWith(s, 'C');
      expect(closets.length > 0).toBe(s.goal === 'chores');
      for (const { col, row } of closets) {
        const ways = [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([c, r]) => isFloor(s, { col: col + c!, row: row + r! }));
        expect(ways).toHaveLength(1);
      }
    }
  });
});

describe('walking', () => {
  it('goes the way the player faces, and stops at a wall', () => {
    const game = newGame('inside');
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
    stand(game, middleOf(cellsWith(game.story, 'C')[0]!));
    expect(run(game, 25)).toContain('calm');
    expect(game.him.here).toBe(false);
    expect(game.timer).toBeGreaterThan(10);
  });

  it('gives time to reach a closet from any room before he moves', () => {
    const { story: s, him } = atHome();
    const closets = cellsWith(s, 'C');
    const steps = cellsWith(s, '.SI').map((cell) => Math.min(...closets.map((closet) => walkLength(s, cell, closet)!)));
    expect((Math.max(...steps) * 3) / 3.3).toBeLessThan(him.wait + 2);
  });

  it('stops the chores while he is inside, and points at a closet instead', () => {
    const game = newGame('inside');
    game.him.wait = 99;
    stand(game, game.items[0]!);
    expect(run(game, 5)).toEqual([]);
    expect(itemsLeft(game)).toBe(5);
    expect(cellsWith(game.story, 'C').map(middleOf)).toContainEqual(nextTarget(game));
  });

  it('keeps a hidden player safe, however long he stands outside', () => {
    for (const closet of cellsWith(story('inside'), 'C')) {
      const game = newGame('inside');
      stand(game, middleOf(closet));
      Object.assign(game.him, middleOf(closetFront(game.story, closet)));
      expect(hidden(game)).toBe(true);
      expect(run(game, 60)).toEqual([]);
      expect(game.scare).toBeGreaterThan(50);
      expect(game.scare).toBeLessThan(MAX_SCARE);
    }
  });

  it('catches a player who does not hide', () => {
    const game = newGame('inside');
    place(game.player, 5, 5);
    place(game.him, 10, 5);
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

  it('never makes him as fast as the player', () => {
    expect(story('watching').run + 0.008 * 90).toBeLessThan(3.3);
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

  it('is all easy until the last easy job, and then a race', () => {
    const game = createGame(story('unknown'), seeded());
    expect(run(game, 60)).toEqual([]);
    expect([game.him.here, itemsLeft(game)]).toEqual([false, 3]);
    expect(finish(game)).toEqual(['item', 'item', 'item', 'danger']);
    expect([game.him.here, itemsLeft(game)]).toEqual([true, 5]);
    expect(nextTarget(game)).toBeNull();
    game.him.wait = Infinity;
    expect(finish(game).at(-1)).toBe('door');
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual(['won']);
  });

  it('is lost when the clock runs out', () => {
    const game = newGame('unknown');
    Object.assign(game, { timer: 1 });
    game.him.wait = Infinity;
    expect(run(game, 1.5)).toEqual(['lost']);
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
    const game = newGame('inside');
    place(game.player, 2, 5);
    place(game.him, 7, 5);
    const before = distance(game.player, game.him);
    expect(run(game, 1)).toEqual(['spotted']);
    const gained = before - distance(game.player, game.him);
    expect(gained).toBeGreaterThan(2);
    expect(gained).toBeLessThan(3.3);
  });

  it('gives up a while after losing sight of the player', () => {
    const game = newGame('inside');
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
      expect('#oDC').not.toContain(game.story.map[row]![col]!);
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
