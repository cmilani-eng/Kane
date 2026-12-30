/**
 * Horror Hub — the rules, with no Phaser, Three.js or browser code: the four stories, their maps,
 * how the player and the monster move, and the scare meter. Distances are metres, angles radians.
 *
 * Each story has its own goal:
 *  - escape: find the way out of a maze;
 *  - chores: last until morning in a house with an upstairs. Each time the lights go out he comes in,
 *            and you hide in a closet. They are in different places each time, in the dark he goes by
 *            what he hears, and one he saw you get into he opens. There is nothing else to do;
 *  - party:  he goes for the guests, then for you, while you pull the levers in the right order. They
 *            open a door, and behind it is a little locked room: find the notes in it, put the code
 *            together and type it into the computer before the time runs out;
 *  - rush:   a few easy jobs, and then a lot of them against the clock. Nothing in it can be
 *            trusted: he jumps out in the middle of it (see FRIGHTS), the building says it is all
 *            over when it is not, and the first way out is him.
 * And its own monster, who follows a rule called his brain:
 *  - statue:  stands still while you look at him, and walks up when you do not. In the maze he also
 *             steps out of a screen somewhere ahead when you have left him behind;
 *  - hunter:  walks the rooms, and runs after you when he sees you, until he loses you. In the
 *             house he also goes to look wherever he heard a noise;
 *  - chaser:  comes nearer whenever you do not look, while it is still a party. Then he catches the
 *             guests one by one, and then he comes for you. They are balloons now, and follow you too;
 *  - watcher: never walks. He appears somewhere he can see you, and looking back fills the meter.
 * The creature in the last story swaps between three of them.
 *
 * Called by: ./HorrorHubScene.ts, ./horrorWorld.ts
 * Tested by: ./horrorRules.test.ts
 */

export const CELL = 3;
export const PLAYER_SPEED = 3.3;
export const RUN_SPEED = 5;
const CROUCH_SPEED = 1.7;
/** How loud you are: standing still, creeping along, walking and running. */
export const NOISES = ['silent', 'quiet', 'hearable', 'loud'] as const;
export type Noise = (typeof NOISES)[number];
/** From how far away he hears each of them, through walls and all. */
const HEARS_AT: Record<Noise, number> = { silent: 0, quiet: 2.5, hearable: 9, loud: Infinity };
export const MAX_SCARE = 100;
const PLAYER_RADIUS = 0.45;
/** The most the camera may look up or down. */
const MAX_PITCH = 1.2;
/** Near enough to a job to do it, and the closest you can stand to one. */
const JOB_AT = 1.7;
const JOB_SOLID = 0.8;
/** Jobs stand this far off the middle, against a wall, to leave room to walk by. */
const JOB_ASIDE = 0.95;
/** The door is set in the wall, so its centre is further away than a thing on the floor. */
const DOOR_AT = 2.4;
/** A monster this close has caught you. Just short of half a corridor, so you can squeeze past. */
const TOUCH_AT = 0.9;
const CATCHES_GUEST_AT = 1.1;
/** How far a hunter or a watcher can see. */
const SIGHT = 16;
/** With the lights out he sees hardly anything, and even less of someone crouching. */
const SIGHT_DARK = 5;
const SIGHT_CROUCHED = 2.5;
/** How long he stands and listens where he heard something, and anywhere else he stops. */
const LISTENS_HEARD = 5;
const LISTENS = 1.5;
/** A hunter still knows where you are for this long after losing sight of you. */
const MEMORY = 3.5;
/** How long a watcher stays before moving on, and how long he lets you stare at him. */
const WATCH_TIME = 8;
const STARE_TIME = 2.5;
/** A statue needs this long to move again after you look away. */
const THAW = 0.7;
/** The maze: he comes out of another screen after this long out of sight, this many cells from you on foot. */
const LEFT_BEHIND = 8;
const STEPS_OUT = [4, 8] as const;
/** The right lever holds the clown up for this long. */
const HELD_UP = 3;
/** From this near, a statue looks more and more alarming. */
const LOOMS_AT = 9;
/** Out of view for this long, and seeing him again is a shock. */
const FORGOTTEN = 1.2;
/** How long the last creature keeps one brain, and how long it waits after changing. */
const CHANGE_EVERY = 16;
const CHANGE_WAIT = 2;
/**
 * The surprises of the party and of the last story: the seconds before he shows himself, and how long he then stays. He
 * cannot hurt you until it is over.
 *  - blink:  while all is still well the lights go out, and he is at the other end of the room;
 *  - rumble: something goes by under the floor, and nothing happens;
 *  - burst:  something goes by under the floor, and comes up through it;
 *  - drop:   he hangs down from the ceiling, with no warning at all;
 *  - dark:   it goes black, and when the light comes back he is there;
 *  - fine:   the sun comes out and it is all over. Then it is not, and he runs after you;
 *  - door:   the way out opens, and he is what is behind it. The real one is where you came in;
 *  - stare:  the music stops, and everybody at the party turns to look at you. Then it goes on;
 *  - gone:   he is not after you any more. He is not anywhere. Then he is round the next corner.
 */
export const FRIGHTS = {
  blink: [0, 1.9],
  rumble: [1.8, 0],
  burst: [0.8, 1.6],
  drop: [0, 1.5],
  dark: [2.6, 1.9],
  fine: [4.5, 1.6],
  door: [0, 1.7],
  stare: [0, 2.6],
  gone: [5, 0],
} as const;
export type Fright = keyof typeof FRIGHTS;
/** He shows himself, and this many seconds later he goes for your face. */
const LUNGES_AT: Record<Fright, number> = { blink: 1.2, rumble: 0, burst: 0.32, drop: 0.2, dark: 0.65, fine: 0.25, door: 0.45, stare: 0, gone: 0 };
/** The same when he has really caught you, and for how long he then has you. */
const CAUGHT_LUNGE = { at: 0.45, hold: 1.1 };
/** His mouth takes this long to close round you, at the end. */
export const SWALLOW = 0.22;
/** After a fright that ends with him running at you, he waits this long, so that you can see where to go. */
const LETS_YOU_SEE = 0.45;
/** The ones that can come at any time, shuffled for each game, and the seconds between them: at least, and how much longer it may be. */
const DECKS: Partial<Record<Goal, { deck: readonly Fright[]; quiet: number; extra: number }>> = {
  rush: { deck: ['rumble', 'burst', 'burst', 'drop', 'drop', 'dark', 'dark', 'fine'], quiet: 7, extra: 8 },
  party: { deck: ['gone', 'drop', 'dark', 'drop', 'dark'], quiet: 9, extra: 8 },
};
/** The party: how long until everybody stares, each time, and not in the last seconds of it. */
const STARES_EVERY = 5;
const STARES_BEFORE = 4;
/** How often shutting down a machine sets one off. */
const MACHINE_BITES = 0.5;
/** He comes up this far in front of you. With no room there he waits for you to turn, but not for ever. */
const SHOWS_AT = 2.5;
const WAITS_FOR_ROOM = 2.5;
/** How far off his eyes are, in m, when the lights go out for the first time. */
const BLINK_AT = 4;
/** For this long after he shows himself your head is turned to him, in s. */
const TURNS_YOU = 0.45;
/** What a fright adds to the meter. It can never fill it. */
const FRIGHT_SCARE = 14;
const FRIGHT_MOST = 85;
/** The easy jobs are done, and this long after, or this near the door, he comes. */
const GOING_HOME = 14;
const NEARLY_HOME = 7;
/** This near the first way out you find out what it is, and then have at least this long to run back. */
const DOOR_BITES = 6;
const RUN_BACK = 40;

/** The time you get before he starts: enough to reach a closet. */
const HEAD_START = 5;
/** The house: how long the lights stay on (at least, and how much longer it may be), and how long he stays. */
const LIGHTS_ON = 15;
const LIGHTS_ON_EXTRA = 9;
const VISIT = 20;
/** If he is still after you when he should leave, he gives up after this much longer. */
const GIVES_UP = 12;
/** Through the closet door he can fill the meter this far. */
const CLOSET_SCARE = 88;
/** How many closets there are, how many steps away one of them always is, and how far apart they are, in cells. */
const CLOSETS = 7;
const CLOSET_NEAR = [1, 5] as const;
const CLOSETS_APART = 3;
/** He climbs in through a window this many steps from you, out of your sight. */
const WINDOW_NEAR = [5, 10] as const;
/** You can get into a closet from this near its doors, with them this near the middle of the view, as an angle. */
const CLOSET_AT = 2;
const CLOSET_FACING = 1.1;
/** Where you are in one, and where you come out: this far into the room from the wall it stands at. */
const IN_CLOSET = -0.3;
const OUT_OF_CLOSET = 0.95;
/** How high the upstairs is, in m, and how many cells the stairs are long. */
export const UPSTAIRS = 3;
export const STAIRS = 2;
/** How often he goes to the closet you are in when he has heard nothing. */
const LUCKY_GUESS = 0.5;
/** While it is still a party, he comes this near behind your back, and this fast. */
const CREEPS_UP = 2.4;
const CREEPS = 1.3;
/** So do the guests he has caught, for as long as you do not look. */
const FOLLOWS = 1.7;
const FOLLOW_SPEED = 0.8;
/** With this many notes found, the lights go out in the locked room. */
const DARK_AT = 3;
/** The party: how long it lasts, how fast the guests run, and how much faster he gets each second he is after you. */
const PARTY_TIME = 22;
const GUEST_SPEED = 1.7;
const AFTER_GUESTS = 2.9;
const SPEEDS_UP = 0.008;
/** The locked room: seconds to look through a thing, from how near, and from how near you can type. */
const SEARCH = 2.6;
const SEARCH_AT = 1.25;
const TYPE_AT = 1.8;
/** How far off the middle of the view the computer may be while you type, as an angle. */
const TYPE_FACING = 0.8;
/** What a wrong code takes off the clock, in s. */
const WRONG_CODE = 10;
/** Which of the things in the locked room is the computer. The others are where a note can be. */
export const COMPUTER = 5;
/** He comes to the little window in its door: how long before the first time, how long he stays, and how long he is gone, at first and at the end. */
const FIRST_KNOCK = 7;
export const KNOCK_STAYS = 3.4;
const KNOCKS_EVERY = [15, 4] as const;
/** How worked up he looks there, 0..1. */
const LOOKS_IN = 0.3;
/**
 * When the clown has caught you, in s from that moment: until when it is black, until when he only
 * looks at you, until when he has you, and the end.
 */
export const CLOWN = { dark: 0.3, looks: 1.2, has: 2.4, end: 3 };
/**
 * When the man in the house has caught you, in s from that moment: until when his hands come up
 * beside his face, until when he draws them back, until when the nails are in you and it is
 * black, and the end.
 */
export const STAB = { claws: 0.4, back: 1, black: 1.14, end: 2.1 };
/** How many easy jobs there are before the rush. */
const EASY_JOBS = 3;
/** What the easy jobs are, as numbers of house chores. */
const EASY_KINDS = [2, 3, 4];

export type StoryId = 'static' | 'inside' | 'watching' | 'unknown';
export type Goal = 'escape' | 'chores' | 'party' | 'rush';
export type Brain = 'statue' | 'hunter' | 'chaser' | 'watcher';
/** `calm` is lights on and nobody after you. `locked` is the little room at the end of the party. */
export type Stage = 'calm' | 'danger' | 'locked';

export interface Story {
  readonly id: StoryId;
  readonly goal: Goal;
  /** The youngest age it is meant for. */
  readonly age: number;
  /** How scary it is, out of 4: the scare meter on its picture. */
  readonly level: 1 | 2 | 3 | 4;
  readonly brains: readonly Brain[];
  /** How many jobs there are, and how many seconds beside one it takes to do. */
  readonly items: number;
  readonly work: number;
  /** Seconds to do them all, for the story with a clock. */
  readonly time: number;
  /** Seconds from midnight until morning, for the one you win by lasting that long. */
  readonly night?: number;
  /** The first row of the map that is upstairs. The stairs end there. */
  readonly upstairs?: number;
  /** His speed when he is after you, and when he is only wandering. */
  readonly run: number;
  readonly walk: number;
  /** Meter points a second: the most he can add, and what being out of his sight takes off. */
  readonly rise: number;
  readonly fall: number;
  /** He scares you from this far away. */
  readonly reach: number;
  /** `#` wall, `.` floor, `o` furniture (blocks feet, not eyes), `b` a bed, `t` a tea table, `^` stairs, `S` you, `M` him, `I` a job, `D` door, `W` a wall with a window, `E` a wall that is the real way out, `G` guest, `,` the locked room, `L` its door from the inside. */
  readonly map: readonly string[];
}

export const STORIES: readonly Story[] = [
  {
    id: 'static',
    goal: 'escape',
    age: 10,
    level: 1,
    brains: ['statue'],
    items: 0,
    work: 0,
    time: 0,
    run: 2.1,
    walk: 2.1,
    rise: 16,
    fall: 14,
    reach: 7,
    map: [
      '###################',
      '#S#o#.............#',
      '#.#.#.#####.#####.#',
      '#.#.......#.......#',
      '#.#######.#######.#',
      '#.........#.......#',
      '###.#######.#####.#',
      '#o#.#.....#M....#.#',
      '#.#.#.###.#.###.#.#',
      '#.#.#.#...#.......#',
      '#.#.#.#.#.#######.#',
      '#.#.#.#.#...#...#.#',
      '#.#.#.#.###.#.#.#.#',
      '#.....#.......#...D',
      '###################',
    ],
  },
  {
    id: 'inside',
    goal: 'chores',
    age: 10,
    level: 2,
    brains: ['hunter'],
    items: 0,
    work: 0,
    time: 0,
    night: 1200,
    upstairs: 16,
    run: 3.6,
    walk: 2,
    rise: 20,
    fall: 9,
    reach: 7,
    map: [
      '##W#####W###W###',
      '#S..##.I.#.I..##',
      '#...##...#....##',
      '#.I.#...o#.oo..W',
      '###.##.###.##.##',
      'W..............W',
      '#.oo.####.o...##',
      'W....##......I##',
      '##.#######.#####',
      '##....oo##..Io##',
      '##I..........o.W',
      '#......o.#....MD',
      '###.####.###W###',
      '#...I###.#######',
      'W.tt.###^#######',
      '#....###^#######',
      '########.###W###',
      '#......#.#.....#',
      'W..bo..#.#.bo..W',
      '#I.....#.#.....#',
      '###.####.####.##',
      'W..............W',
      '##.###.####.####',
      '#...##...##....#',
      'W...##...##.ob.W',
      '#...##I..##...I#',
      '#W######W###W###',
    ],
  },
  {
    id: 'watching',
    goal: 'party',
    age: 10,
    level: 3,
    brains: ['chaser'],
    items: 4,
    work: 0,
    time: 110,
    run: 4.25,
    walk: 4.25,
    rise: 24,
    fall: 8,
    reach: 8,
    map: [
      '#####################',
      '#S....G...#I....#####',
      '#...o...G.#.###.#####',
      '#.........#...#.#####',
      '#.G..M..o.......#####',
      '#...o...G.#.###.#####',
      '#.........#..I#.#####',
      '####.###.##.#.#.#####',
      '#I...#.....#....#####',
      '#..#...o.#....#.#####',
      '##.###.#.#.##.#.##,,E',
      '#......#I..#....DL,,#',
      '#####################',
    ],
  },
  {
    id: 'unknown',
    goal: 'rush',
    age: 10,
    level: 4,
    brains: ['hunter', 'statue', 'watcher'],
    items: 5,
    work: 1.5,
    time: 110,
    run: 4,
    walk: 2,
    rise: 34,
    fall: 5,
    reach: 11,
    map: [
      '#################',
      'ES..#....I#....I#',
      '#...#.oo..#.oo..#',
      '#.....oo....oo..#',
      '###.###.####.##.#',
      '#I....#.#..#....#',
      '#.ooo.#.#.I#.oo.#',
      '#.....#.#..#.oo.#',
      '##.##......#....#',
      '#..##.##.###.####',
      '#.I#...#........#',
      '#..#.o.#.oo.oo..#',
      '#....M...oo.oo.I#',
      '#..#.I.#........D',
      '#################',
    ],
  },
];

export interface Point {
  x: number;
  z: number;
}

export interface Cell {
  readonly col: number;
  readonly row: number;
}

export interface Item extends Point {
  /** Which chore, or which lever: its place in the list of them. */
  readonly kind: number;
  /** The stage it belongs to: the last story has easy jobs first and different ones later. */
  readonly when: Stage;
  /** Seconds of work put into it so far. */
  work: number;
  got: boolean;
  /** You are standing at it: a lever moves once each time you walk up. */
  near: boolean;
  /** The sign on the note hidden in it, if there is one. */
  readonly note?: number | undefined;
}

export interface Guest extends Point {
  yaw: number;
  caught: boolean;
  goal: Cell | null;
}

/** What just happened, for the sounds and the words on screen. */
export type GameEvent =
  | 'item'
  | 'wrong'
  | 'door'
  /** The calm is over, and (in the house) it is back. */
  | 'danger'
  | 'calm'
  | 'guest'
  | 'yours'
  | 'spotted'
  | 'heard'
  | 'seen'
  | 'appear'
  | 'change'
  /** The easy jobs are done. A fright begins, he shows himself, and the way out was a trap. */
  | 'home'
  | 'omen'
  | 'boo'
  /** He goes for your face. */
  | 'lunge'
  | 'trap'
  /** The door has shut behind you, there was no note in there, that was not the code, and he is at the window. */
  | 'locked'
  | 'empty'
  | 'denied'
  | 'knock'
  /** You are in a closet, out of it again, and he knows which one you are in. */
  | 'hid'
  | 'out'
  | 'opens'
  | 'won'
  | 'lost';

export interface Game {
  readonly story: Story;
  readonly player: Point & { yaw: number; pitch: number; crouched: boolean };
  readonly him: Point & {
    yaw: number;
    /** Whether he is in the building at all. */
    here: boolean;
    /** Which of the story's brains he is using. */
    brain: number;
    walking: boolean;
    /** Seconds before he does anything. */
    wait: number;
    /** Hunter: seconds he still knows where you are, and where he is wandering to. */
    memory: number;
    goal: Cell | null;
    /** Hunter: whether his goal is a place he heard something. */
    heard: boolean;
    /** Hunter: whether he knows which closet you are in, and is on his way to open it. */
    opens: boolean;
    /** Watcher: seconds until he moves on, and how long you have been staring. Statue: seconds left behind, and until he can move. Hunter: seconds he has stood listening. */
    stay: number;
    stare: number;
    /** Seconds until the last creature changes. */
    change: number;
    /** Seconds since you last had him on the screen. */
    unseen: number;
    /** Chaser: seconds he has been after you. */
    after: number;
  };
  readonly items: Item[];
  readonly guests: Guest[];
  /** The kinds of the levers, in the order they open the door. */
  readonly order: readonly number[];
  door: Point;
  /** The locked room: the number that goes with each sign, the signs in the order the computer wants them, and what has been typed. */
  readonly code: readonly number[];
  readonly asked: readonly number[];
  readonly typed: number[];
  /** The surprise going on now: how long it has been, and whether he has shown himself. */
  fright: { readonly kind: Fright; for: number; shown: boolean } | null;
  readonly deck: Fright[];
  untilFright: number;
  /** Where the closets are now. Each is set into a wall, with one way in. */
  closets: readonly Cell[];
  noise: Noise;
  stage: Stage;
  /** Seconds until the stage ends, where a clock decides it. */
  timer: number;
  /** Seconds since midnight, in the house. */
  night: number;
  scare: number;
  outcome: 'playing' | 'won' | 'lost';
  readonly random: () => number;
}

export interface MoveInput {
  /** -1..1, forwards and to the right. */
  readonly ahead: number;
  readonly side: number;
  readonly run: boolean;
  readonly crouch: boolean;
  /** Half the width of the player's view, so "looking at him" means he is on the screen. */
  readonly halfView: number;
  /** A number typed at the computer, or -1 to take the last one back. */
  readonly digit?: number | undefined;
  /** The button for closets has just been pressed. */
  readonly use?: boolean;
}

const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

export const cellOf = (p: Point): Cell => ({ col: Math.floor(p.x / CELL), row: Math.floor(p.z / CELL) });
export const middleOf = (c: Cell): Point => ({ x: (c.col + 0.5) * CELL, z: (c.row + 0.5) * CELL });
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

export function tileAt(story: Story, { col, row }: Cell): string {
  return story.map[row]?.[col] ?? '#';
}

export function isWall(story: Story, cell: Cell): boolean {
  const tile = tileAt(story, cell);
  return '#DWEL'.includes(tile);
}

/** What stands in the way of feet, but not of eyes. */
export const FURNITURE = 'obt';

export function isFloor(story: Story, cell: Cell): boolean {
  return !isWall(story, cell) && !FURNITURE.includes(tileAt(story, cell));
}

/** How high the floor is here. The upstairs is drawn beside the downstairs, not over it, so a map is still flat. */
export function heightAt(story: Story, at: Point): number {
  const cell = cellOf(at);
  if (!story.upstairs || cell.row >= story.upstairs) return story.upstairs ? UPSTAIRS : 0;
  return tileAt(story, cell) === '^' ? UPSTAIRS * (1 - (story.upstairs - at.z / CELL) / STAIRS) : 0;
}

/** Where you can run, and where you can also crouch and are heard. */
export const canRun = ({ goal }: Story): boolean => goal !== 'escape';
export const canCrouch = ({ goal }: Story): boolean => goal === 'chores';

/** Everywhere he can stand. */
const ROOM = '.SMIG';

/** Every cell with one of these tiles. */
export function cellsWith(story: Story, tiles: string): Cell[] {
  const found: Cell[] = [];
  story.map.forEach((line, row) => {
    [...line].forEach((tile, col) => {
      if (tiles.includes(tile)) found.push({ col, row });
    });
  });
  return found;
}

/** Whether nothing but furniture stands between two points. */
export function canSee(story: Story, a: Point, b: Point): boolean {
  const steps = Math.ceil(distance(a, b) / 0.2);
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    if (isWall(story, cellOf({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }))) return false;
  }
  return true;
}

/** The way from a point to another, as an angle off the way the player faces: 0 ahead, positive to the right. */
export function bearing(player: Game['player'], to: Point): number {
  const angle = Math.atan2(to.x - player.x, -(to.z - player.z)) + player.yaw;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Steps on foot from every reachable cell to `to`, by `row,col`. */
function stepsTo(story: Story, to: Cell): Map<string, number> {
  const steps = new Map([[`${to.row},${to.col}`, 0]]);
  const queue = [to];
  for (const cell of queue) {
    const next = steps.get(`${cell.row},${cell.col}`)! + 1;
    for (const [dc, dr] of STEPS) {
      const near = { col: cell.col + dc, row: cell.row + dr };
      const key = `${near.row},${near.col}`;
      if (steps.has(key) || !isFloor(story, near)) continue;
      steps.set(key, next);
      queue.push(near);
    }
  }
  return steps;
}

/** How many cells apart two places are on foot, or null when there is no way. */
export function walkLength(story: Story, from: Cell, to: Cell): number | null {
  return stepsTo(story, to).get(`${from.row},${from.col}`) ?? null;
}

function nextCell(story: Story, from: Cell, to: Cell): Cell {
  const steps = stepsTo(story, to);
  let best = from;
  let least = steps.get(`${from.row},${from.col}`) ?? Infinity;
  for (const [dc, dr] of STEPS) {
    const near = { col: from.col + dc, row: from.row + dr };
    const count = steps.get(`${near.row},${near.col}`) ?? Infinity;
    if (count < least) [best, least] = [near, count];
  }
  return best;
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

const shuffled = <T>(list: readonly T[], random: () => number): T[] =>
  list
    .map((value) => ({ value, at: random() }))
    .sort((x, y) => x.at - y.at)
    .map(({ value }) => value);

const sameCell = (a: Cell, b: Cell): boolean => a.col === b.col && a.row === b.row;

/** The one way into a closet. */
export function closetFront(story: Story, closet: Cell): Cell {
  const [dc, dr] = STEPS.find(([c, r]) => isFloor(story, { col: closet.col + c, row: closet.row + r }))!;
  return { col: closet.col + dc, row: closet.row + dr };
}

/** Every piece of wall a closet can be set into: with a room on one side only, and nothing standing there. */
export const closetPlaces = (story: Story): Cell[] =>
  cellsWith(story, '#').filter(({ col, row }) => {
    const open = STEPS.map(([c, r]) => ({ col: col + c, row: row + r })).filter((cell) => !isWall(story, cell));
    return open.length === 1 && '.S'.includes(tileAt(story, open[0]!));
  });

/** New places for the closets, and always one that can be reached in time. */
function moveClosets(story: Story, player: Point, old: readonly Cell[], random: () => number): Cell[] {
  const steps = stepsTo(story, cellOf(player));
  const all = shuffled(closetPlaces(story), random);
  const free = all.filter((cell) => !old.some((was) => sameCell(was, cell)));
  // Only where every near one was used last time does one of them come back.
  const near = [...free, ...all].filter((cell) => {
    const { col, row } = closetFront(story, cell);
    const away = steps.get(`${row},${col}`) ?? Infinity;
    return away >= CLOSET_NEAR[0] && away <= CLOSET_NEAR[1];
  });
  // The one you are standing in stays, or you would be inside a wall.
  const chosen = old.filter((cell) => sameCell(cell, cellOf(player)));
  for (const cell of [...near.slice(0, 1), ...free]) {
    if (chosen.length < CLOSETS && chosen.every((it) => Math.hypot(it.col - cell.col, it.row - cell.row) >= CLOSETS_APART)) chosen.push(cell);
  }
  return chosen;
}

/** What stands in the locked room: the computer straight ahead as you come in, and something to look through at every other wall, in a different place each time. */
function lockedItems(story: Story, random: () => number): Item[] {
  const door = middleOf(cellsWith(story, 'L')[0]!);
  const spots = cellsWith(story, ',').flatMap((cell) => {
    const { x, z } = middleOf(cell);
    return STEPS.filter(([c, r]) => tileAt(story, { col: cell.col + c, row: cell.row + r }) === '#').map(([c, r]) => ({ x: x + c * JOB_ASIDE, z: z + r * JOB_ASIDE }));
  });
  const kinds = shuffled(Array.from({ length: COMPUTER }, (_, kind) => kind), random);
  const notes = shuffled(Array.from({ length: COMPUTER }, (_, sign) => (sign < story.items ? sign : undefined)), random);
  return spots.map((spot) => {
    const own = spot.z === door.z ? { kind: COMPUTER } : { kind: kinds.pop()!, note: notes.pop() };
    return { ...spot, ...own, when: 'locked', work: 0, got: false, near: false };
  });
}

export function createGame(story: Story, random: () => number = Math.random): Game {
  const spots = cellsWith(story, 'I').map((cell, kind) => {
    const { x, z } = middleOf(cell);
    const [dc, dr] = STEPS.find(([c, r]) => isWall(story, { col: cell.col + c, row: cell.row + r }))!;
    return { x: x + dc * JOB_ASIDE, z: z + dr * JOB_ASIDE, kind };
  });
  const some = (count: number, when: Stage): Item[] =>
    shuffled(spots, random)
      .slice(0, count)
      .map((spot) => ({ ...spot, when, work: 0, got: false, near: false }));
  const items = some(story.items, story.goal === 'chores' ? 'calm' : 'danger');
  if (story.goal === 'rush') items.push(...some(EASY_JOBS, 'calm').map((item, i) => ({ ...item, kind: EASY_KINDS[i]! })));
  const start = middleOf(cellsWith(story, 'S')[0]!);
  const order = shuffled(items.map((item) => item.kind), random);
  const party = story.goal === 'party';
  if (party) items.push(...lockedItems(story, random));
  return {
    story,
    // Facing into the building: the start is always in the top left corner.
    player: { ...start, yaw: -Math.PI * 0.75, pitch: 0, crouched: false },
    him: {
      ...middleOf(cellsWith(story, 'M')[0]!),
      yaw: 0,
      here: story.goal === 'escape' || story.goal === 'party',
      brain: 0,
      walking: false,
      wait: HEAD_START,
      memory: 0,
      goal: null,
      heard: false,
      opens: false,
      stay: 0,
      stare: 0,
      change: CHANGE_EVERY,
      unseen: 0,
      after: 0,
    },
    items,
    guests: cellsWith(story, 'G').map((cell) => ({ ...middleOf(cell), yaw: random() * 6, caught: false, goal: null })),
    order,
    door: middleOf(cellsWith(story, 'D')[0]!),
    code: party ? order.map(() => Math.floor(random() * 10)) : [],
    asked: party ? shuffled(order, random) : [],
    typed: [],
    fright: null,
    deck: shuffled(DECKS[story.goal]?.deck ?? [], random),
    untilFright: story.goal === 'party' ? STARES_EVERY : (DECKS[story.goal]?.quiet ?? 0),
    closets: story.goal === 'chores' ? moveClosets(story, start, [], random) : [],
    noise: 'silent',
    stage: story.goal === 'escape' ? 'danger' : 'calm',
    timer: story.goal === 'party' ? PARTY_TIME : LIGHTS_ON + random() * LIGHTS_ON_EXTRA,
    night: 0,
    scare: 0,
    outcome: 'playing',
    random,
  };
}

/** The jobs on the list now. The housework stays on it while he is inside. */
export const jobs = ({ story, items, stage }: Game): Item[] => items.filter((item) => item.when === (story.goal === 'chores' ? 'calm' : stage));
export const itemsLeft = (game: Game): number => jobs(game).filter((item) => !item.got).length;
/** The computer in the locked room, while you are in there. */
const computer = (game: Game): Item | undefined => (game.stage === 'locked' ? jobs(game).find((item) => item.kind === COMPUTER) : undefined);
export const doorOpen = (game: Game): boolean =>
  computer(game)?.got ?? ((game.stage === 'danger' || game.story.goal === 'rush') && game.story.goal !== 'chores' && itemsLeft(game) === 0);
/** Whether the way out is one. */
const doorReal = ({ story, stage, door }: Game): boolean => stage !== 'calm' && (!cellsWith(story, 'E').length || tileAt(story, cellOf(door)) === 'E');
/** Whether the time you have left decides it. */
export const onTheClock = ({ story, stage }: Game): boolean => story.time > 0 && stage === (story.goal === 'party' ? 'locked' : 'danger');
/** Whether the building looks as if nothing were wrong. */
export const seemsFine = ({ stage, fright }: Game): boolean => stage === 'calm' || (fright?.kind === 'fine' && !fright.shown);
/** Whether there is no light at all. */
export const lightsOut = ({ fright }: Game): boolean => (fright?.kind === 'dark' && !fright.shown) || (fright?.kind === 'blink' && fright.shown);
/** 0..1: how much is a little bit wrong with the last building before it all goes wrong. */
export const dread = ({ story, stage, items }: Game): number =>
  story.goal === 'rush' && stage === 'calm' ? items.filter((item) => item.when === 'calm' && item.got).length / EASY_JOBS : 0;
export const brainOf = (game: Game): Brain => game.story.brains[game.him.brain]!;
const isCloset = ({ closets }: Game, cell: Cell): boolean => closets.some((closet) => sameCell(closet, cell));
export const hidden = (game: Game): boolean => isCloset(game, cellOf(game.player));

/** A place in front of a closet's wall, this far into the room, or behind it for less than 0. */
function byCloset(story: Story, closet: Cell, out: number): Point {
  const [from, to] = [middleOf(closet), middleOf(closetFront(story, closet))];
  const k = 0.5 + out / CELL;
  return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k };
}

/** The closet you could get into from here, if there is one. */
export function closetInReach(game: Game): Cell | null {
  const { story, player, closets } = game;
  if (hidden(game)) return null;
  const inReach = (closet: Cell): boolean => {
    const doors = byCloset(story, closet, 0.1);
    return distance(doors, player) < CLOSET_AT && Math.abs(bearing(player, doors)) < CLOSET_FACING && canSee(story, player, doors);
  };
  return closets.find(inReach) ?? null;
}

/** Into the closet in front of you, or out of the one you are in. */
function useCloset(game: Game): GameEvent[] {
  const { story, player, him } = game;
  if (hidden(game)) {
    Object.assign(player, byCloset(story, cellOf(player), OUT_OF_CLOSET));
    him.opens = false;
    return ['out'];
  }
  const closet = closetInReach(game);
  if (!closet) return [];
  const [back, front] = [middleOf(closet), middleOf(closetFront(story, closet))];
  Object.assign(player, byCloset(story, closet, IN_CLOSET), { yaw: Math.atan2(back.x - front.x, back.z - front.z), pitch: 0 });
  him.opens = him.here && him.memory > 0;
  return him.opens ? ['hid', 'opens'] : ['hid'];
}

/** The job you are doing at this moment. */
export function atWork(game: Game): Item | null {
  if (game.stage === 'locked') {
    // They stand close together: the nearest of them.
    const spot = nearest(game.player, jobs(game).filter((item) => !item.got && item.kind !== COMPUTER));
    return spot && distance(spot, game.player) < SEARCH_AT ? spot : null;
  }
  if (!game.story.work || (game.story.goal === 'chores' && game.stage === 'danger')) return null;
  return jobs(game).find((item) => !item.got && distance(item, game.player) < JOB_AT) ?? null;
}
/** How many seconds the job you are doing takes. */
export const workTime = ({ story, stage }: Game): number => (stage === 'locked' ? SEARCH : story.work);

/** Whether you are standing at the computer with its door still shut, and looking at it. */
export function atComputer(game: Game): boolean {
  const desk = computer(game);
  return !!desk && !desk.got && distance(desk, game.player) < TYPE_AT && Math.abs(bearing(game.player, desk)) < TYPE_FACING;
}

/** How worked up he is, 0..1: how close a statue is, whether a hunter is after you, how long you have stared at a watcher. */
export function rage(game: Game): number {
  const { him, player } = game;
  if (game.outcome === 'lost' || (game.fright?.shown && game.stage !== 'calm')) return 1;
  if (game.stage === 'locked') return LOOKS_IN;
  if (him.wait > 0 || game.stage === 'calm') return 0;
  switch (brainOf(game)) {
    case 'statue':
      return Math.max(0, 1 - distance(him, player) / LOOMS_AT);
    case 'hunter':
      return him.memory > 0 || him.opens ? 1 : him.heard ? 0.6 : 0;
    case 'chaser':
      return him.after > 0 ? 1 : 0.6;
    case 'watcher':
      return Math.min(1, him.stare / STARE_TIME);
  }
}

/** Turn the player's head. */
export function look(game: Game, yaw: number, pitch: number): void {
  game.player.yaw += yaw;
  game.player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, game.player.pitch + pitch));
}

const nearest = <T extends Point>(to: Point, list: readonly T[]): T | null =>
  list.reduce<T | null>((best, one) => (best && distance(best, to) <= distance(one, to) ? best : one), null);

/** The way to the nearest closet on foot, one cell at a time: in the dark, an arrow through the walls is no help. */
function wayToCloset({ story, player, closets }: Game): Point {
  const here = cellOf(player);
  const steps = stepsTo(story, here);
  const away = (closet: Cell): number => {
    const { col, row } = closetFront(story, closet);
    return steps.get(`${row},${col}`) ?? Infinity;
  };
  const closest = closets.reduce((a, b) => (away(b) < away(a) ? b : a));
  const front = closetFront(story, closest);
  return middleOf(sameCell(here, front) ? closest : nextCell(story, here, front));
}

/** Where the arrow points, or null for the parts you have to work out for yourself. */
export function nextTarget(game: Game): Point | null {
  const { story, player, stage } = game;
  if (doorOpen(game)) return stage === 'calm' || story.goal === 'party' || doorReal(game) ? game.door : null;
  if (story.goal === 'chores' && stage === 'danger') return hidden(game) ? null : wayToCloset(game);
  if (stage === 'danger' || story.goal === 'party') return null;
  return nearest(player, jobs(game).filter((item) => !item.got));
}

function blocked(game: Game, x: number, z: number): boolean {
  const { story, player } = game;
  const r = PLAYER_RADIUS;
  const inWall = [
    [x - r, z - r],
    [x + r, z - r],
    [x - r, z + r],
    [x + r, z + r],
  ]
    .map(([cx, cz]) => cellOf({ x: cx!, z: cz! }))
    .some((cell) => !isFloor(story, cell));
  // Only on the way in, so nobody is ever stuck inside a machine, or inside a man who may not move.
  const solid: Point[] = game.him.here && brainOf(game) === 'statue' ? [...jobs(game), game.him] : jobs(game);
  return inWall || solid.some((it) => distance(it, { x, z }) < Math.min(JOB_SOLID, distance(it, player)));
}

function movePlayer(game: Game, input: MoveInput, dt: number): void {
  const { player, story } = game;
  if (hidden(game)) {
    // There is no room in there to do anything but look out.
    player.crouched = false;
    game.noise = 'silent';
    return;
  }
  const running = input.run && canRun(story);
  player.crouched = input.crouch && !running && canCrouch(story);
  const from = { x: player.x, z: player.z };
  // A diagonal is no faster than walking straight.
  const step = ((running ? RUN_SPEED : player.crouched ? CROUCH_SPEED : PLAYER_SPEED) * dt) / Math.max(1, Math.hypot(input.ahead, input.side));
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  const x = player.x + (-sin * input.ahead + cos * input.side) * step;
  const z = player.z + (-cos * input.ahead - sin * input.side) * step;
  // One direction at a time, so he slides along a wall instead of sticking to it.
  if (!blocked(game, x, player.z)) player.x = x;
  if (!blocked(game, player.x, z)) player.z = z;
  const moved = distance(from, player) > step * 0.05;
  game.noise = !moved ? 'silent' : running ? 'loud' : player.crouched ? 'quiet' : 'hearable';
}

/** Walks someone through the rooms towards a point. Returns whether there was any way left to go. */
function walk(story: Story, who: Point & { yaw: number }, to: Point, speed: number, dt: number): boolean {
  const [here, there] = [cellOf(who), cellOf(to)];
  const target = sameCell(here, there) ? to : middleOf(nextCell(story, here, there));
  const gap = distance(who, target);
  if (gap < 0.01) return false;
  const step = Math.min(gap, speed * dt);
  who.yaw = Math.atan2(target.x - who.x, target.z - who.z);
  who.x += ((target.x - who.x) / gap) * step;
  who.z += ((target.z - who.z) / gap) * step;
  return true;
}

/** The guests run for wherever is furthest from him, and once he has them they come after you when you do not look. */
function stepGuests({ story, guests, him, player, random }: Game, halfView: number, dt: number): void {
  for (const guest of guests) {
    if (guest.caught) {
      const seen = Math.abs(bearing(player, guest)) < halfView && canSee(story, guest, player);
      if (!seen && distance(guest, player) > FOLLOWS) walk(story, guest, player, FOLLOW_SPEED, dt);
      guest.yaw = Math.atan2(player.x - guest.x, player.z - guest.z);
      continue;
    }
    if (!guest.goal || sameCell(guest.goal, cellOf(guest))) {
      const ways = Array.from({ length: 5 }, () => pick(cellsWith(story, ROOM), random));
      guest.goal = ways.reduce((a, b) => (distance(middleOf(b), him) > distance(middleOf(a), him) ? b : a));
    }
    walk(story, guest, middleOf(guest.goal), GUEST_SPEED, dt);
  }
}

/** Puts the watcher somewhere he can see the player from, behind them if there is such a place. */
function appear(game: Game, halfView: number): void {
  const { story, player, him } = game;
  const seen = cellsWith(story, ROOM)
    .map(middleOf)
    .filter((p) => distance(p, player) >= 5 && distance(p, player) <= SIGHT - 3 && canSee(story, p, player));
  const behind = seen.filter((p) => Math.abs(bearing(player, p)) > halfView);
  const spots = behind.length ? behind : seen;
  // With nowhere to stand (a tight corner) he waits where he is.
  if (spots.length) Object.assign(him, pick(spots, game.random));
  him.stay = WATCH_TIME;
  him.stare = 0;
}

/** Moves him to a place round a corner from the player, on their way to the door if he can. */
function stepOut(game: Game): boolean {
  const { story, player, him } = game;
  const [toYou, toDoor] = [cellOf(player), cellOf(game.door)].map((cell) => stepsTo(story, cell));
  const steps = (from: Map<string, number>, cell: Cell): number => from.get(`${cell.row},${cell.col}`) ?? Infinity;
  const near = cellsWith(story, ROOM).filter((cell) => {
    const count = steps(toYou!, cell);
    return count >= STEPS_OUT[0] && count <= STEPS_OUT[1] && !canSee(story, middleOf(cell), player);
  });
  const ahead = near.filter((cell) => steps(toDoor!, cell) < steps(toDoor!, cellOf(player)));
  him.stay = 0;
  if (!near.length) return false;
  Object.assign(him, middleOf(pick(ahead.length ? ahead : near, game.random)));
  return true;
}

export const ahead = (from: Point, yaw: number, d: number): Point => ({ x: from.x - Math.sin(yaw) * d, z: from.z - Math.cos(yaw) * d });

/** Where he shows himself: right in front of the player's eyes, or in the dark across the room. `anywhere`: also out of their sight. */
function showsAt({ story, player, fright }: Game, halfView: number, anywhere: boolean): Point | null {
  if (fright!.kind === 'blink') {
    const far = cellsWith(story, ROOM)
      .map(middleOf)
      .filter((p) => distance(p, player) > 3 && distance(p, player) < SIGHT && (anywhere || Math.abs(bearing(player, p)) < halfView * 0.7) && canSee(story, p, player));
    const off = (p: Point): number => Math.abs(distance(p, player) - BLINK_AT);
    return far.length ? far.reduce((a, b) => (off(b) < off(a) ? b : a)) : null;
  }
  for (const n of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
    const turn = (n * Math.PI) / 8;
    if (!anywhere && Math.abs(turn) > halfView * 0.6) return null;
    const spot = ahead(player, player.yaw + turn, SHOWS_AT);
    if (isFloor(story, cellOf(spot)) && canSee(story, player, ahead(player, player.yaw + turn, SHOWS_AT + 0.5))) return spot;
  }
  return null;
}

function startFright(game: Game, kind: Fright): GameEvent[] {
  game.fright = { kind, for: 0, shown: kind === 'stare' };
  if (game.stage !== 'calm') game.him.here = false;
  return kind === 'blink' ? [] : ['omen'];
}

/**
 * His jump at your face, now or when he has caught you (`caught` seconds ago): how long ago he
 * began it, below 0 while he is still about to, and how long he has you before his mouth closes.
 */
export function lunge({ story, fright }: Game, caught: number | null): { since: number; hold: number } | null {
  if (caught !== null) return story.goal === 'party' ? { since: caught - CLOWN.looks, hold: CLOWN.has - CLOWN.looks - SWALLOW } : { since: caught - CAUGHT_LUNGE.at, hold: CAUGHT_LUNGE.hold };
  if (!fright?.shown || fright.kind === 'stare') return null;
  const [before, stays] = FRIGHTS[fright.kind];
  const at = LUNGES_AT[fright.kind];
  return { since: fright.for - before - at, hold: stays - at - SWALLOW };
}

/** Starts the surprises, and sees them through. */
function stepFright(game: Game, halfView: number, dt: number): GameEvent[] {
  const { story, him, player, fright } = game;
  const surprises = DECKS[story.goal];
  if (!surprises) return [];
  const party = story.goal === 'party';
  if (!fright) {
    if (party && game.stage === 'calm') return game.timer > STARES_BEFORE && (game.untilFright -= dt) <= 0 ? startFright(game, 'stare') : [];
    // Nothing comes between you and the last run for the door, and at the party not while he is after the others.
    if (game.stage !== 'danger' || him.wait > 0 || (party && !him.after) || (doorOpen(game) && nextTarget(game)) || (game.untilFright -= dt) > 0) return [];
    const kind = game.deck.shift()!;
    game.deck.push(kind);
    return startFright(game, kind);
  }
  const [before, stays] = FRIGHTS[fright.kind];
  fright.for += dt;
  if (!fright.shown && stays) {
    if (fright.for < before) return [];
    // In the locked room there is no time for that.
    const waited = game.stage === 'locked' || fright.for > before + WAITS_FOR_ROOM;
    const spot = showsAt(game, halfView, waited);
    // With no room for him anywhere, the lights must still come back on.
    if (!spot && waited) game.fright = null;
    if (!spot) return [];
    Object.assign(him, spot, { here: true, yaw: Math.atan2(player.x - spot.x, player.z - spot.z) });
    Object.assign(fright, { for: before, shown: true });
    game.scare = Math.max(game.scare, Math.min(FRIGHT_MOST, game.scare + FRIGHT_SCARE));
    return ['boo'];
  }
  // Whoever stares at a wall is made to look round.
  if (fright.shown && fright.kind !== 'stare' && fright.for < before + TURNS_YOU && Math.abs(bearing(player, him)) > halfView * 0.3) look(game, -bearing(player, him) * Math.min(1, dt * 14), -player.pitch * Math.min(1, dt * 14));
  if (fright.for < before + stays) {
    const at = before + LUNGES_AT[fright.kind];
    return lunge(game, null) && fright.for >= at && fright.for - dt < at ? ['lunge'] : [];
  }
  game.fright = null;
  game.untilFright = fright.kind === 'stare' ? STARES_EVERY : surprises.quiet + game.random() * surprises.extra;
  if (game.stage === 'locked') {
    // The door never opened. He is outside it, where he was.
    atTheWindow(game);
    return [];
  }
  him.here = game.stage === 'danger' || party;
  if (game.stage === 'calm') return [];
  if (fright.kind === 'fine' || fright.kind === 'door') {
    Object.assign(him, { brain: story.brains.indexOf('hunter'), memory: MEMORY + LETS_YOU_SEE, change: CHANGE_EVERY, wait: LETS_YOU_SEE, goal: null });
    return fright.kind === 'fine' ? ['spotted'] : ['trap'];
  }
  stepOut(game);
  Object.assign(him, { wait: Math.max(him.wait, 1), memory: 0, goal: null });
  return [];
}

function stepHim(game: Game, looking: boolean, sees: boolean, input: MoveInput, dt: number): GameEvent[] {
  const { story, him, player } = game;
  const events: GameEvent[] = [];
  him.walking = false;

  if (him.wait > 0) {
    him.wait -= dt;
    return events;
  }
  if (game.stage === 'calm') {
    // At the party he only stands there and looks at you. But never quite where he stood before.
    if (!looking && distance(him, player) > CREEPS_UP) walk(story, him, player, CREEPS, dt);
    him.yaw = Math.atan2(player.x - him.x, player.z - him.z);
    return events;
  }
  if (story.brains.length > 1) {
    him.change -= dt;
    if (him.change <= 0) {
      him.brain = (him.brain + 1) % story.brains.length;
      Object.assign(him, { change: CHANGE_EVERY, wait: CHANGE_WAIT, memory: 0, goal: null, stay: 0, stare: 0 });
      return ['change'];
    }
  }

  const faceYou = (): void => {
    him.yaw = Math.atan2(player.x - him.x, player.z - him.z);
  };
  switch (brainOf(game)) {
    case 'statue':
      him.stay = sees ? 0 : him.stay + dt;
      if (story.goal === 'escape' && him.stay > LEFT_BEHIND && stepOut(game)) return ['appear'];
      him.stare = looking ? THAW : him.stare - dt;
      if (looking) faceYou();
      else if (him.stare <= 0) him.walking = walk(story, him, player, story.run * (story.brains.length > 1 ? 0.45 : 1), dt);
      break;
    case 'hunter': {
      const dark = story.goal === 'chores';
      const closet = hidden(game) ? closetFront(story, cellOf(player)) : null;
      if (closet && him.opens) {
        Object.assign(him, { memory: 0, heard: true, goal: closet, stay: 0 });
        him.walking = walk(story, him, middleOf(closet), story.run, dt);
        break;
      }
      if (dark && distance(him, player) < HEARS_AT[game.noise]) {
        // To where the noise came from.
        if (!him.heard && him.memory <= 0) events.push('heard');
        Object.assign(him, { heard: true, goal: cellOf(player), stay: 0 });
      }
      if (sees) {
        if (him.memory <= 0) events.push('spotted');
        him.memory = MEMORY;
      } else him.memory = closet ? 0 : him.memory - dt;
      if (him.memory > 0) {
        Object.assign(him, { goal: null, heard: false, stay: 0 });
        him.walking = walk(story, him, player, story.run, dt);
        break;
      }
      // With you out of sight in a closet, he goes from one closet to the next.
      if (!him.goal && closet) him.goal = game.random() < LUCKY_GUESS ? closet : closetFront(story, pick(game.closets, game.random));
      him.goal ??= pick(cellsWith(story, ROOM), game.random);
      him.walking = walk(story, him, middleOf(him.goal), him.heard ? story.run : story.walk, dt);
      if (him.walking) break;
      him.stay += dt;
      if (dark && him.stay < (him.heard ? LISTENS_HEARD : LISTENS)) {
        // He listens at the doors. He only opens one he saw you get into.
        const doors = game.closets.find((it) => sameCell(closetFront(story, it), him.goal!));
        if (doors) him.yaw = Math.atan2(middleOf(doors).x - him.x, middleOf(doors).z - him.z);
        break;
      }
      Object.assign(him, { goal: null, heard: false, stay: 0 });
      break;
    }
    case 'chaser': {
      const free = game.guests.filter((guest) => !guest.caught);
      const prey = nearest(him, free);
      if (!prey) {
        him.after += dt;
        him.walking = walk(story, him, player, story.run + him.after * SPEEDS_UP, dt);
        break;
      }
      him.walking = walk(story, him, prey, AFTER_GUESTS, dt);
      if (distance(him, prey) > CATCHES_GUEST_AT) break;
      prey.caught = true;
      events.push('guest');
      if (free.length === 1) {
        faceYou();
        him.wait = CHANGE_WAIT;
        events.push('yours');
      }
      break;
    }
    case 'watcher':
      him.stay -= dt;
      if (looking) him.stare += dt;
      if (him.stare > STARE_TIME || (him.stay <= 0 && !looking)) {
        appear(game, input.halfView);
        events.push('appear');
      }
      faceYou();
  }
  return events;
}

/** Meter points a second right now: more the closer he is, less when he cannot see you. */
function scareRate(game: Game, looking: boolean, sees: boolean): number {
  const { story, him, player } = game;
  const near = 1 - distance(him, player) / story.reach;
  if (!him.here || (him.wait > 0 && game.stage !== 'locked') || game.stage === 'calm' || game.fright) return -story.fall;
  if (game.stage === 'locked') return game.scare < FRIGHT_MOST ? story.rise * 0.3 : 0;
  if (hidden(game) && near > 0) return game.scare < CLOSET_SCARE ? story.rise * near : 0;
  if (!sees) return -story.fall;
  if (brainOf(game) === 'watcher') return looking ? story.rise : story.rise * 0.2;
  return near > 0 ? story.rise * near : -story.fall;
}

/** Where he climbs in: beside a window near the player, but not in front of their eyes. */
function wayIn({ story, player, random }: Game): Point {
  const steps = stepsTo(story, cellOf(player));
  const good = (cells: Cell[], most: number): Cell[] =>
    cells.filter((cell) => {
      const away = steps.get(`${cell.row},${cell.col}`) ?? Infinity;
      return away >= WINDOW_NEAR[0] && away <= most && !canSee(story, middleOf(cell), player);
    });
  const windows = good(cellsWith(story, 'W').map((cell) => closetFront(story, cell)), WINDOW_NEAR[1]);
  // From a few places there is no such window, and he is simply round a corner.
  return middleOf(pick(windows.length ? windows : good(cellsWith(story, ROOM), Infinity), random));
}

/** Outside the door of the locked room, about to look in. */
const atTheWindow = ({ story, him }: Game): void => void Object.assign(him, middleOf(cellsWith(story, 'L')[0]!), { yaw: Math.PI / 2, here: false, wait: FIRST_KNOCK });

/** Moves the story on when its clock, or its list of jobs, says so. */
function stepStage(game: Game, dt: number): GameEvent[] {
  const { story, him, player } = game;
  if (game.stage === 'calm' || (!seemsFine(game) && !(game.stage === 'locked' && doorOpen(game)))) game.timer -= dt;
  const arrive = (): GameEvent[] => {
    game.stage = 'danger';
    const from = story.goal === 'party' ? him : story.goal === 'chores' ? wayIn(game) : middleOf(cellsWith(story, 'M')[0]!);
    Object.assign(him, { x: from.x, z: from.z, here: true, memory: 0, goal: null, heard: false, opens: hidden(game), stay: 0, unseen: 0 });
    if (story.goal === 'chores') game.closets = moveClosets(story, game.player, game.closets, game.random);
    him.wait = story.goal === 'party' ? CHANGE_WAIT : HEAD_START;
    game.timer = story.goal === 'chores' ? VISIT : story.time;
    // The lights have hardly gone when the floor does.
    if (story.goal === 'rush') game.fright = { kind: 'burst', for: 0.4, shown: false };
    if (story.goal === 'party') game.untilFright = DECKS.party!.quiet;
    // Nobody sits out the whole night in one closet.
    return him.opens ? ['danger', 'opens'] : ['danger'];
  };
  if (game.stage === 'calm') {
    const over = game.timer <= 0 || (story.goal === 'rush' && distance(game.door, player) < NEARLY_HOME);
    return over && (story.goal !== 'rush' || itemsLeft(game) === 0) ? arrive() : [];
  }
  if (story.goal === 'party' && game.stage === 'danger' && doorOpen(game) && distance(game.door, player) < DOOR_AT) {
    // It shuts behind you, and he is on the other side of it.
    const { x, z } = middleOf(cellsWith(story, 'L')[0]!);
    game.stage = 'locked';
    game.door = middleOf(cellsWith(story, 'E')[0]!);
    game.timer = story.time;
    Object.assign(player, { x: x + CELL / 2 + PLAYER_RADIUS + 0.05, z, yaw: -Math.PI / 2, pitch: 0 });
    game.fright = null;
    atTheWindow(game);
    return ['locked'];
  }
  if (story.goal === 'rush' && !game.fright && doorOpen(game) && !doorReal(game)) {
    const front = middleOf(closetFront(story, cellOf(game.door)));
    if (distance(front, player) > DOOR_BITES || !canSee(story, front, player)) return [];
    Object.assign(him, front, { here: true, yaw: Math.atan2(player.x - front.x, player.z - front.z) });
    game.fright = { kind: 'door', for: 0, shown: true };
    game.door = middleOf(cellsWith(story, 'E')[0]!);
    game.timer = Math.max(game.timer, RUN_BACK);
    return ['boo'];
  }
  if (story.goal === 'chores' && game.timer <= (him.memory > 0 || him.opens ? -GIVES_UP : 0)) {
    game.stage = 'calm';
    him.here = him.opens = false;
    game.timer = LIGHTS_ON + game.random() * LIGHTS_ON_EXTRA;
    return ['calm'];
  }
  return [];
}

/** Does the job the player is standing at. */
function stepJobs(game: Game, dt: number): GameEvent[] {
  const { story, player } = game;
  let done = false;
  if (story.goal === 'party' && game.stage !== 'locked') {
    if (game.stage === 'calm') return [];
    for (const lever of jobs(game)) {
      const near = distance(lever, player) < JOB_AT;
      const arrived = near && !lever.near;
      lever.near = near;
      if (!arrived || lever.got) continue;
      if (lever.kind !== game.order[jobs(game).filter((item) => item.got).length]) {
        for (const item of jobs(game)) item.got = false;
        return ['wrong'];
      }
      done = lever.got = true;
      game.him.wait = HELD_UP;
    }
  } else {
    const job = atWork(game);
    if (!job) return [];
    job.work += dt;
    done = job.got = job.work >= workTime(game);
    if (done && game.stage === 'locked' && job.note === undefined) {
      comeToWindow(game);
      return ['empty'];
    }
    if (done && game.stage === 'locked' && jobs(game).filter((item) => item.got && item.note !== undefined).length === DARK_AT) return ['item', ...startFright(game, 'dark')];
  }
  if (!done) return [];
  if (story.goal === 'rush') {
    if (game.stage === 'danger' && game.random() < MACHINE_BITES) game.untilFright = 0.5;
    if (game.stage === 'calm' && itemsLeft(game) === 0) {
      game.timer = GOING_HOME;
      return ['home'];
    }
    if (game.stage === 'calm' && !game.fright) startFright(game, 'blink');
  }
  return [doorOpen(game) ? 'door' : 'item'];
}

/** He is about to look in, whether he was only just there or not. */
const comeToWindow = ({ him }: Game): void => void Object.assign(him, { here: false, wait: 0 });

/** The locked room: what is typed at the computer, and him at the little window in its door. */
function stepLocked(game: Game, digit: number | undefined, dt: number): GameEvent[] {
  const { story, him, typed, asked, code } = game;
  const events: GameEvent[] = [];
  if (digit !== undefined && atComputer(game)) {
    if (digit < 0) typed.pop();
    else typed.push(digit);
    if (typed.length === asked.length) {
      if (asked.every((sign, i) => typed[i] === code[sign])) {
        computer(game)!.got = true;
        events.push('door');
      } else {
        typed.length = 0;
        game.timer -= WRONG_CODE;
        comeToWindow(game);
        events.push('denied');
      }
    }
  }
  if (game.fright || (him.wait -= dt) > 0) return events;
  him.here = !him.here;
  const [first, last] = KNOCKS_EVERY;
  him.wait = him.here ? KNOCK_STAYS : (last + ((first - last) * Math.max(0, game.timer)) / story.time) * (0.7 + game.random() * 0.6);
  if (him.here) {
    game.scare = Math.max(game.scare, Math.min(FRIGHT_MOST, game.scare + FRIGHT_SCARE));
    events.push('knock');
  }
  return events;
}

export function stepGame(game: Game, input: MoveInput, dt: number): GameEvent[] {
  if (game.outcome !== 'playing') return [];
  const { story, player, him } = game;
  const events: GameEvent[] = input.use ? useCloset(game) : [];
  movePlayer(game, input, dt);

  events.push(...stepJobs(game, dt));
  const finished = story.night ? (game.night += dt) >= story.night : doorOpen(game) && doorReal(game) && distance(game.door, player) < DOOR_AT;
  if (finished) {
    game.outcome = 'won';
    return [...events, 'won'];
  }
  events.push(...stepStage(game, dt), ...stepFright(game, input.halfView, dt));
  if (game.stage === 'locked') events.push(...stepLocked(game, input.digit, dt));

  const sight = story.goal !== 'chores' ? SIGHT : player.crouched ? SIGHT_CROUCHED : SIGHT_DARK;
  const sees = him.here && !hidden(game) && distance(him, player) < sight && canSee(story, him, player);
  const looking = sees && Math.abs(bearing(player, him)) < input.halfView;
  if (looking && him.unseen > FORGOTTEN && him.wait <= 0 && !game.fright && game.stage === 'danger') events.push('seen');
  him.unseen = looking ? 0 : him.unseen + dt;
  if (him.here && !game.fright && game.stage !== 'locked') events.push(...stepHim(game, looking, sees, input, dt));
  if (game.stage === 'danger') stepGuests(game, input.halfView, dt);

  game.scare = Math.max(0, Math.min(MAX_SCARE, game.scare + scareRate(game, looking, sees) * dt));
  const brain = brainOf(game);
  // A statue cannot so much as lift a hand until he thaws, so you can squeeze past.
  const canTouch = him.here && him.wait <= 0 && !game.fright && game.stage === 'danger' && !hidden(game) && brain !== 'watcher' && !(brain === 'statue' && him.stare > 0);
  const late = onTheClock(game) && game.timer <= 0;
  const opened = him.opens && him.wait <= 0 && distance(him, middleOf(closetFront(story, cellOf(player)))) < 0.05;
  if (opened || (canTouch && distance(him, player) < TOUCH_AT) || late || game.scare >= MAX_SCARE) {
    game.scare = MAX_SCARE;
    game.outcome = 'lost';
    events.push('lost');
  }
  return events;
}
