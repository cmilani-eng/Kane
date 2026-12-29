import { describe, expect, it } from 'vitest';
import {
  bearing,
  brainOf,
  canSee,
  cellOf,
  cellsWith,
  createGame,
  distance,
  isWall,
  itemsLeft,
  look,
  MAX_SCARE,
  middleOf,
  nextTarget,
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

function newGame(id: StoryId, seed = 1): Game {
  const game = createGame(story(id), seeded(seed));
  game.him.wait = 0;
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

  it('spare the youngest the face-in-yours ending', () => {
    expect(STORIES.filter((s) => !s.jump).map((s) => s.id)).toEqual(['static']);
  });

  it.each(STORIES.map((s) => [s.id, s] as const))('%s has a closed map where everything can be reached', (_id, s) => {
    const width = s.map[0]!.length;
    s.map.forEach((line, row) => {
      expect(line).toHaveLength(width);
      for (const col of [0, width - 1]) expect(isWall(s, { col, row })).toBe(true);
      expect(line).toMatch(/^[#.oSMID]+$/);
    });
    for (const line of [s.map[0]!, s.map.at(-1)!]) expect(line).toMatch(/^#+$/);
    for (const tile of 'SMD') expect(cellsWith(s, tile)).toHaveLength(1);

    const start = cellsWith(s, 'S')[0]!;
    const door = cellsWith(s, 'D')[0]!;
    expect(cellsWith(s, 'I').length).toBeGreaterThan(s.items);
    for (const cell of cellsWith(s, 'IM')) expect(walkLength(s, start, cell)).not.toBeNull();
    expect(walkLength(s, start, { col: door.col - 1, row: door.row })).not.toBeNull();
    // He never starts within sight of the player.
    expect(canSee(s, middleOf(start), middleOf(cellsWith(s, 'M')[0]!))).toBe(false);
  });
});

describe('walking', () => {
  it('goes the way the player faces, and stops at a wall', () => {
    const game = newGame('static');
    game.player.yaw = -Math.PI / 2; // facing right
    const from = { ...game.player };
    run(game, 0.5, { ...STILL, ahead: 1 });
    expect(game.player.x).toBeGreaterThan(from.x + 1);
    expect(game.player.z).toBeCloseTo(from.z);
    run(game, 5, { ...STILL, ahead: 1 });
    expect(cellOf(game.player)).toEqual({ col: 3, row: 1 });
  });

  it('sidesteps to the right of where the player faces', () => {
    const game = newGame('static');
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

describe('finding things', () => {
  it('opens the door only when everything is found', () => {
    const game = newGame('inside');
    game.him.wait = Infinity;
    const door = cellsWith(game.story, 'D')[0]!;
    // The cell in front of this door is also a place for a key: leave another one unfound.
    const last = game.items.find((item) => distance(item, game.door) > 5)!;
    for (const item of game.items) if (item !== last) item.got = true;
    place(game.player, door.col - 1, door.row);
    run(game, 0.5, { ...STILL, ahead: -0.01 });
    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual([]);
    expect(nextTarget(game)).toBe(last);

    Object.assign(game.player, { x: last.x, z: last.z });
    expect(run(game, 0.1)).toEqual(['door']);
    expect(itemsLeft(game)).toBe(0);
    expect(nextTarget(game)).toBe(game.door);

    Object.assign(game.player, { x: game.door.x - 2, z: game.door.z });
    expect(run(game, 0.1)).toEqual(['won']);
    expect(game.outcome).toBe('won');
  });

  it('puts the things in different places from one go to the next', () => {
    const places = [1, 2, 3, 4, 5].map((seed) => JSON.stringify(newGame('watching', seed * 7919).items));
    expect(new Set(places).size).toBeGreaterThan(1);
  });
});

describe('Static Man (a statue)', () => {
  const corridor = (): Game => {
    const game = newGame('static');
    place(game.player, 1, 3);
    place(game.him, 3, 3);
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
    run(game, 1);
    expect(distance(game.player, game.him)).toBeLessThan(before - 1);
  });

  it('catches a player who never looks', () => {
    const game = corridor();
    faceHim(game);
    look(game, Math.PI, 0);
    expect(run(game, 10)).toContain('lost');
    expect(game.scare).toBe(MAX_SCARE);
  });

  it('is slow enough for a child to walk away from', () => {
    expect(story('static').run).toBeLessThan(2);
  });
});

describe("He's Inside (a hunter)", () => {
  it('runs at a player he sees, but slower than they can', () => {
    const game = newGame('inside');
    place(game.player, 1, 9);
    place(game.him, 6, 9);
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
      expect('#oD').not.toContain(game.story.map[row]![col]!);
    }
  });
});

describe("He's Watching (a watcher)", () => {
  it('scares far faster when looked at than when only watching', () => {
    const meter = (turn: number): number => {
      const game = newGame('watching');
      place(game.player, 1, 8);
      place(game.him, 5, 8);
      game.him.stay = 99;
      faceHim(game);
      look(game, turn, 0);
      run(game, 1);
      return game.scare;
    };
    expect(meter(Math.PI)).toBeGreaterThan(0);
    expect(meter(0)).toBeGreaterThan(meter(Math.PI) * 3);
  });

  it('vanishes when stared at, to somewhere else he can see from', () => {
    const game = newGame('watching');
    place(game.player, 1, 8);
    place(game.him, 5, 8);
    game.him.stay = 99;
    faceHim(game);
    const from = { x: game.him.x, z: game.him.z };
    expect(run(game, 2.7)).toContain('appear');
    expect(distance(from, game.him)).toBeGreaterThan(0);
    expect(distance(game.player, game.him)).toBeGreaterThanOrEqual(5);
    expect(canSee(game.story, game.him, game.player)).toBe(true);
  });

  it('calms down out of his sight', () => {
    const game = newGame('watching');
    game.scare = 50;
    game.him.stay = 99;
    expect(canSee(game.story, game.him, game.player)).toBe(false);
    run(game, 1);
    expect(game.scare).toBeLessThan(45);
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
  const game = createGame(story('inside'), seeded());
  const from = { x: game.him.x, z: game.him.z };
  run(game, 4);
  expect(distance(from, game.him)).toBe(0);
  game.outcome = 'lost';
  const at = { ...game.player };
  expect(run(game, 1, { ...STILL, ahead: 1 })).toEqual([]);
  expect(game.player).toEqual(at);
});
