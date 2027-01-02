/**
 * Squad Showdown — the rules of the team shooter: the five weapons, the three to throw, the team sizes, the five maps, and
 * one step of a match. The fight is decided flat on the floor (x across, y down, angles turning
 * from x towards y), with a height only for jumping; showdownWorld3d.ts shows it in first person.
 * No Phaser and no network in here.
 *
 * A match is shared without a server deciding it: each browser moves and hurts only the fighters
 * it owns (its player, or everybody in practice), and draws the rest from what the others send.
 * A shot is sent once and flown by every browser, so it looks the same everywhere, but only the
 * browser that owns the fighter it reaches takes the health off.
 *
 * Called by: ShowdownScene.ts, showdownWorld3d.ts, showdownLobby.ts, showdownNet.ts
 * Tested by: showdownRules.test.ts
 */

export const WEAPON_IDS = ['sword', 'sniper', 'slingshot', 'rpg', 'minigun'] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];

export interface Weapon {
  readonly damage: number;
  /** Seconds between two shots. */
  readonly cooldown: number;
  /** How fast a shot flies, in arena units a second. 0 is a swing, which lands at once. */
  readonly speed: number;
  /** How far a shot flies, or how far a swing reaches. */
  readonly range: number;
  /** The most a shot strays from the aim, in radians either way. */
  readonly spread: number;
  /** How far an explosion reaches. 0 is none. */
  readonly blast: number;
  /** How many walls a shot bounces off before it stops. */
  readonly bounces: number;
  /** The holder's walking speed, as a share of SPEED. */
  readonly move: number;
}

/** Each is strong one way and weak another: reach against speed, one big hit against many small. */
export const WEAPONS: Record<WeaponId, Weapon> = {
  // Two swings win a duel and nobody runs faster, but it has to get there first.
  sword: { damage: 50, cooldown: 0.45, speed: 0, range: 78, spread: 0, blast: 0, bounces: 0, move: 1.3 },
  // Reaches across the arena and nearly ends a fight in one shot; a miss leaves a long wait.
  sniper: { damage: 80, cooldown: 1.6, speed: 1500, range: 1500, spread: 0, blast: 0, bounces: 0, move: 0.9 },
  // Quick, light on the feet and bounces round corners; each stone does little.
  slingshot: { damage: 20, cooldown: 0.22, speed: 700, range: 760, spread: 0.03, blast: 0, bounces: 2, move: 1.1 },
  // Hurts everybody near where it lands, its owner too; slow to reload, heavy to carry.
  rpg: { damage: 65, cooldown: 2, speed: 1400, range: 900, spread: 0, blast: 115, bounces: 0, move: 0.8 },
  // A wall of bullets up close; they scatter, fall short, and the gun is the heaviest of all.
  minigun: { damage: 8, cooldown: 0.07, speed: 900, range: 560, spread: 0.13, blast: 0, bounces: 0, move: 0.65 },
};

/** Thrown with the other hand, a few for each life: each player picks one to go with their weapon. */
export const SIDE_IDS = ['grenade', 'smoke', 'katana'] as const;
export type SideId = (typeof SIDE_IDS)[number];
/** Anything that is fired or thrown. */
export type ArmId = WeaponId | SideId;
export const SIDES: Record<SideId, Weapon & { /** How many a fighter carries. */ readonly count: number }> = {
  // Bounces off one wall and bursts where it stops, its thrower not spared.
  grenade: { damage: 60, cooldown: 0.7, speed: 560, range: 430, spread: 0, blast: 125, bounces: 1, move: 1, count: 3 },
  // Hurts nobody: where it lands, a cloud nobody sees through.
  smoke: { damage: 0, cooldown: 0.7, speed: 520, range: 360, spread: 0, blast: 0, bounces: 1, move: 1, count: 5 },
  // A blade thrown straight and fast: less than a sword's swing, from a distance.
  katana: { damage: 35, cooldown: 0.35, speed: 1000, range: 520, spread: 0, blast: 0, bounces: 0, move: 1, count: 10 },
};
const ARMS: Record<ArmId, Weapon> = { ...WEAPONS, ...SIDES };
/** The numbers they go by between browsers: weapons first, as they always were. */
const ARM_IDS: readonly ArmId[] = [...WEAPON_IDS, ...SIDE_IDS];
/** How long a cloud of smoke hangs, and how far it reaches. */
export const SMOKE_TIME = 8;
export const SMOKE_SIZE = 150;

/** Team sizes: this player's side first when practising, the host's side first with friends. */
export const MODE_IDS = ['1v1', '2v2', '3v3', '5v5', '2v1', '5v3', '3v1', '5v1'] as const;
export type ModeId = (typeof MODE_IDS)[number];
export type Team = 0 | 1;

export const teamSizes = (mode: ModeId): readonly [number, number] => {
  const [a, b] = mode.split('v').map(Number);
  return [a!, b!];
};
export const MAX_PLAYERS = 10;

export const ARENA = { w: 1600, h: 1000 } as const;
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const MAP_IDS = ['arena', 'backrooms', 'ship', 'skyscraper', 'castle'] as const;
export type MapId = (typeof MAP_IDS)[number];
/** A place to fight: its walls, and the one thing that is different there. */
export interface GameMap {
  readonly walls: readonly Rect[];
  /** Seconds a knocked-out fighter waits. */
  readonly respawn: number;
  /** Whether the small map in the corner works. */
  readonly radar: boolean;
  /** How many times as far a slide goes. */
  readonly slide: number;
  /** Nothing round the edge: a player who steps off it is knocked out. */
  readonly edge: boolean;
  /** No player stands still: each jumps again the moment they land. */
  readonly bounce: boolean;
  /** How many times as hard a jump pushes off. */
  readonly jump: number;
}
const PLAIN = { respawn: 3, radar: true, slide: 1, edge: false, bounce: false, jump: 1 } as const;
/** The left half of a map's walls, and the same again mirrored: neither team has the better side. */
const mirrored = (...left: readonly (readonly [number, number, number, number])[]): Rect[] =>
  left.flatMap(([x, y, w, h]) => (x + w / 2 === ARENA.w / 2 ? [{ x, y, w, h }] : [{ x, y, w, h }, { x: ARENA.w - x - w, y, w, h }]));

export const MAPS: Record<MapId, GameMap> = {
  // The arena: back in the fight after one second, not three.
  arena: { ...PLAIN, respawn: 1, walls: mirrored([760, 380, 80, 240], [380, 180, 200, 50], [380, 770, 200, 50], [300, 440, 50, 120]) },
  // The backrooms: rows of thin walls with doorways, and no map in the corner to find the way.
  backrooms: {
    ...PLAIN,
    radar: false,
    walls: mirrored([785, 90, 30, 240], [785, 670, 30, 240], [785, 430, 30, 140], [300, 90, 30, 200], [300, 400, 30, 200], [300, 710, 30, 200], [540, 230, 30, 220], [540, 560, 30, 220]),
  },
  // The cargo ship: containers on a wet deck, where a slide carries twice as far.
  ship: { ...PLAIN, slide: 2, walls: mirrored([700, 120, 200, 60], [700, 820, 200, 60], [770, 400, 60, 200], [360, 290, 60, 190], [360, 620, 200, 60]) },
  // The skyscraper: a roof with no rail.
  skyscraper: { ...PLAIN, edge: true, walls: mirrored([770, 440, 60, 120], [420, 250, 90, 70], [420, 680, 90, 70], [250, 470, 40, 60]) },
  // The bouncy castle: every player keeps bouncing, and higher than a jump.
  castle: { ...PLAIN, bounce: true, jump: 1.25, walls: mirrored([740, 440, 120, 120], [380, 200, 100, 100], [380, 700, 100, 100], [560, 460, 60, 80]) },
};

export const SPEED = 230;
export const BODY = 18;
export const SHOT_SIZE = 5;
export const HEALTH = 100;
/** The first team to knock the other out this many times wins. */
export const KILLS_TO_WIN = 10;
/** Running is this many times as fast as walking; a slide is faster still, lasts this long, and then needs a rest. */
export const SPRINT = 1.5;
export const SLIDE_SPEED = 2.2;
export const SLIDE_TIME = 0.5;
const SLIDE_REST = 0.8;
/** A jump: how hard it pushes off, what pulls it back, and the rest on the ground before the next. */
export const JUMP = 400;
const GRAVITY = 1100;
const JUMP_REST = 0.3;
/** With its feet this high, a fighter is over the shots: they fly at chest height. */
export const CLEAR = 55;
/** Nothing hurts a fighter for this long after it comes back, so nobody is shot where they appear. */
export const SAFE_TIME = 1.5;
const SWING_ARC = 1.1;

export interface Fighter {
  readonly id: string;
  readonly team: Team;
  readonly weapon: WeaponId;
  /** What it throws, how many it has left, and the seconds until it may throw again. */
  readonly side: SideId;
  sides: number;
  toss: number;
  /** Where it starts, and where a player comes back to. */
  readonly home: { readonly x: number; readonly y: number };
  /** A practice bot, which comes back somewhere new each time. */
  readonly bot: boolean;
  readonly maxHp: number;
  x: number;
  y: number;
  /** How high its feet are off the floor, and how fast that is changing. */
  z: number;
  vz: number;
  /** Above 0: seconds left of a slide, which goes the way (sx, sy). Below 0: the rest after one. */
  slide: number;
  sx: number;
  sy: number;
  aim: number;
  /** 0 is knocked out. */
  hp: number;
  /** How many times it was knocked out: the other team's points. */
  deaths: number;
  /** Seconds until it may shoot again, jump again, until it comes back, and until it can be hurt. Counted by its owner only. */
  cooldown: number;
  rest: number;
  respawn: number;
  safe: number;
  /** Its player left the match: it stays down, and its knock-outs still count. */
  gone: boolean;
}

/** A pull of the trigger, as it is sent to the other browsers: who, with what, from where, which way. */
export interface Fire {
  readonly by: string;
  readonly weapon: ArmId;
  readonly x: number;
  readonly y: number;
  readonly a: number;
}

export interface Shot {
  readonly by: string;
  readonly team: Team;
  readonly weapon: ArmId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How much further it flies. */
  left: number;
  bounces: number;
}

export interface World {
  readonly map: MapId;
  /** The clouds of smoke hanging in it, and the seconds each has left. */
  smokes: { x: number; y: number; left: number }[];
  fighters: Fighter[];
  shots: Shot[];
}

export interface Input {
  /** Which way to walk; any length. */
  x: number;
  y: number;
  aim: number;
  fire: boolean;
  /** Pressed to throw the side weapon. */
  toss?: boolean;
  /** Held to run, pressed to jump, pressed to slide. */
  sprint?: boolean;
  jump?: boolean;
  slide?: boolean;
}

export type ShowdownEvent =
  | { kind: 'fire'; fire: Fire }
  | { kind: 'hit'; x: number; y: number }
  | { kind: 'boom'; x: number; y: number; r: number }
  | { kind: 'smoke'; x: number; y: number }
  | { kind: 'out'; id: string };

export interface Seat {
  id: string;
  team: Team;
  weapon: WeaponId;
  /** A grenade, unless another was picked. */
  side?: SideId;
  bot?: boolean;
}

/**
 * A match with everybody at their own end. The smaller team gets the health the bigger one has
 * between them, so one against five is hard but fair.
 */
export function createWorld(seats: readonly Seat[], map: MapId = 'arena'): World {
  here = MAPS[map];
  const size = [0, 1].map((team) => seats.filter((seat) => seat.team === team).length);
  const placed = [0, 0];
  const fighters = seats.map(({ id, team, weapon, side = 'grenade', bot = false }): Fighter => {
    const home = { x: team === 0 ? 90 : ARENA.w - 90, y: (ARENA.h * ++placed[team]!) / (size[team]! + 1) };
    const maxHp = Math.round(HEALTH * Math.max(1, size[1 - team]! / size[team]!));
    const aim = team === 0 ? 0 : Math.PI;
    return { id, team, weapon, side, sides: SIDES[side].count, toss: 0, home, bot, maxHp, ...home, ...GROUNDED, aim, hp: maxHp, deaths: 0, cooldown: 0, respawn: 0, safe: SAFE_TIME, gone: false };
  });
  return { map, smokes: [], fighters, shots: [] };
}

/** This player and, only in practice, bots to fill the mode. Bots get any weapon. */
export function practiceSeats(mode: ModeId, weapon: WeaponId, random: () => number, side: SideId = 'grenade'): Seat[] {
  const [mine, theirs] = teamSizes(mode);
  const any = (): WeaponId => WEAPON_IDS[Math.floor(random() * WEAPON_IDS.length)]!;
  return [
    { id: 'me', team: 0, weapon, side },
    ...Array.from({ length: mine - 1 }, (_, i): Seat => ({ id: `ally${i}`, team: 0, weapon: any(), bot: true })),
    ...Array.from({ length: theirs }, (_, i): Seat => ({ id: `foe${i}`, team: 1, weapon: any(), bot: true })),
  ];
}

/** The team a newcomer joins: the first with a free seat, or the emptier one when the room is over-full. */
export function pickTeam(mode: ModeId, teams: readonly Team[]): Team {
  const sizes = teamSizes(mode);
  const count = [0, 1].map((team) => teams.filter((t) => t === team).length);
  if (count[0]! < sizes[0]) return 0;
  if (count[1]! < sizes[1]) return 1;
  return count[0]! <= count[1]! ? 0 : 1;
}

/** True when both teams are exactly as big as the mode says: no bots fill a gap with friends. */
export function teamsFit(mode: ModeId, teams: readonly Team[]): boolean {
  const sizes = teamSizes(mode);
  return [0, 1].every((team) => teams.filter((t) => t === team).length === sizes[team]);
}

export const scoreOf = (world: World, team: Team): number =>
  world.fighters.reduce((sum, fighter) => sum + (fighter.team === team ? 0 : fighter.deaths), 0);

/** The team that has won, or null. A team whose players all left has lost. */
export function winnerOf(world: World): Team | null {
  for (const team of [0, 1] as const) {
    const foes = world.fighters.filter((fighter) => fighter.team !== team);
    if (scoreOf(world, team) >= KILLS_TO_WIN || (foes.length > 0 && foes.every((fighter) => fighter.gone))) return team;
  }
  return null;
}

/** Standing on the floor, not sliding. */
const GROUNDED = { z: 0, vz: 0, slide: 0, sx: 0, sy: 0, rest: 0 } as const;

/**
 * The map of the match being played: set by `createWorld`, and again by every step of a world.
 * shortcut: one for the whole page, so `clearLine` needs no world; two matches at once on different maps would need it passed along.
 */
let here: GameMap = MAPS.arena;

/** `open`: the edge of the map is no wall, for a player on a roof with no rail. */
const inWall = (x: number, y: number, pad: number, open = false): boolean =>
  (!open && (x < pad || y < pad || x > ARENA.w - pad || y > ARENA.h - pad)) ||
  here.walls.some((wall) => x > wall.x - pad && x < wall.x + wall.w + pad && y > wall.y - pad && y < wall.y + wall.h + pad);

/**
 * How a blast at (x, y) sounds to someone standing at `from` and facing `aim`.
 * `near`: 1 right beside them, down to 0 across the whole arena. `pan`: -1 left, 1 right.
 */
export function heardFrom(from: { x: number; y: number }, aim: number, x: number, y: number): { near: number; pan: number } {
  const [dx, dy] = [x - from.x, y - from.y];
  const far = Math.hypot(dx, dy);
  // Right of the way they face is (-sin, cos): the same turn the movement keys use.
  return { near: Math.max(0, 1 - far / Math.hypot(ARENA.w, ARENA.h)), pan: far < 1 ? 0 : (dy * Math.cos(aim) - dx * Math.sin(aim)) / far };
}

/**
 * Whether a straight line between two points is clear of walls: can one see, or shoot, the other.
 * With `pad`, whether something that wide either side can pass along it.
 */
export function clearLine(ax: number, ay: number, bx: number, by: number, pad = 0): boolean {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 12);
  for (let i = 1; i < steps; i++) {
    if (inWall(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps, pad)) return false;
  }
  return true;
}

/** Whether one point can be seen from another: no wall between them, and no smoke. */
export function sees(world: World, ax: number, ay: number, bx: number, by: number): boolean {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy || 1;
  return (
    clearLine(ax, ay, bx, by) &&
    !world.smokes.some((smoke) => {
      // The nearest the line comes to the middle of the cloud.
      const along = Math.min(1, Math.max(0, ((smoke.x - ax) * dx + (smoke.y - ay) * dy) / long));
      return Math.hypot(ax + dx * along - smoke.x, ay + dy * along - smoke.y) < SMOKE_SIZE * 0.8;
    })
  );
}

/** How close an enemy may be to a fighter's home before it is no place to come back to: anywhere, and in sight of it. */
const HOME_ROOM = 450;
const HOME_SIGHT = 900;

/** Whether a living enemy stands near a fighter's home, or watches it from its own half of the yard. */
function homeWatched(world: World, me: Fighter): boolean {
  const { x, y } = me.home;
  return world.fighters.some((foe) => {
    if (foe.team === me.team || foe.hp <= 0 || foe.gone) return false;
    const far = Math.hypot(foe.x - x, foe.y - y);
    return far < HOME_ROOM || (far < HOME_SIGHT && clearLine(foe.x, foe.y, x, y));
  });
}

/**
 * Where a knocked-out bot comes back, and a player whose home is watched: a random place out of its enemies' sight, away from them and from
 * where it fell. With nowhere like that, the best of the places tried.
 */
function freshSpot(world: World, me: Fighter, random: () => number): { x: number; y: number } {
  const avoid = world.fighters.filter((fighter) => fighter === me || (fighter.team !== me.team && fighter.hp > 0));
  let best = me.home;
  let most = 0;
  for (let i = 0; i < 40 && most < 800; i++) {
    const [x, y] = [random() * ARENA.w, random() * ARENA.h];
    if (inWall(x, y, BODY)) continue;
    // Out of sight is worth as much as this far away, so 800 is both.
    const room = Math.min(...avoid.map((at) => Math.min(400, Math.hypot(at.x - x, at.y - y)) + (at !== me && clearLine(at.x, at.y, x, y) ? 0 : 400)));
    if (room > most) [most, best] = [room, { x, y }];
  }
  return best;
}

function knockOut(fighter: Fighter, events: ShowdownEvent[]): void {
  Object.assign(fighter, GROUNDED, { hp: 0, deaths: fighter.deaths + 1, respawn: here.respawn });
  events.push({ kind: 'out', id: fighter.id });
}

function hurt(fighter: Fighter, damage: number, owned: ReadonlySet<string>, events: ShowdownEvent[]): void {
  if (!owned.has(fighter.id) || fighter.hp <= 0 || fighter.safe > 0) return;
  fighter.hp = Math.max(0, fighter.hp - damage);
  if (fighter.hp <= 0) knockOut(fighter, events);
}

/** An explosion spares the shooter's team mates, not the shooter. */
function explode(world: World, shot: Shot, owned: ReadonlySet<string>, events: ShowdownEvent[]): void {
  const { blast, damage } = ARMS[shot.weapon];
  events.push({ kind: 'boom', x: shot.x, y: shot.y, r: blast });
  for (const fighter of world.fighters) {
    if (fighter.team === shot.team && fighter.id !== shot.by) continue;
    if (Math.hypot(fighter.x - shot.x, fighter.y - shot.y) < blast + BODY) hurt(fighter, damage, owned, events);
  }
}

/** Puts a pull of the trigger into the world: a shot starts flying, or a swing lands on whoever is in reach. */
export function applyFire(world: World, fire: Fire, owned: ReadonlySet<string>, events: ShowdownEvent[]): void {
  const shooter = world.fighters.find((fighter) => fighter.id === fire.by);
  if (!shooter) return;
  const weapon = ARMS[fire.weapon];
  if (weapon.speed > 0) {
    const shot = { by: fire.by, team: shooter.team, weapon: fire.weapon, x: fire.x, y: fire.y, left: weapon.range, bounces: weapon.bounces };
    world.shots.push({ ...shot, vx: Math.cos(fire.a) * weapon.speed, vy: Math.sin(fire.a) * weapon.speed });
    return;
  }
  for (const fighter of world.fighters) {
    if (fighter.team === shooter.team || fighter.hp <= 0) continue;
    const dx = fighter.x - fire.x;
    const dy = fighter.y - fire.y;
    const turn = Math.atan2(dy, dx) - fire.a;
    const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    if (Math.hypot(dx, dy) > weapon.range + BODY || off > SWING_ARC || !clearLine(fire.x, fire.y, fighter.x, fighter.y)) continue;
    events.push({ kind: 'hit', x: fighter.x, y: fighter.y });
    hurt(fighter, weapon.damage, owned, events);
  }
}

/**
 * Up and down: a jump when asked (on the bouncy castle, always), and the fall back to the floor.
 * Only for players: a practice bot keeps its feet on the ground, whatever it is asked and wherever it is.
 */
function leap(fighter: Fighter, jump: boolean, dt: number): void {
  if (fighter.bot) return;
  if (fighter.z <= 0) {
    fighter.rest = Math.max(0, fighter.rest - dt);
    if (!here.bounce && !(jump && fighter.rest <= 0 && fighter.slide <= 0)) return;
    fighter.vz = JUMP * here.jump;
  }
  fighter.z += fighter.vz * dt;
  fighter.vz -= GRAVITY * dt;
  if (fighter.z <= 0) Object.assign(fighter, { z: 0, vz: 0, rest: JUMP_REST });
}

/** Walking, running and sliding. Returns false when the fighter went off the edge of a map that has one. */
function walk(fighter: Fighter, input: Input, dt: number): boolean {
  let length = Math.hypot(input.x, input.y);
  if (fighter.slide > 0) {
    fighter.slide -= dt;
    if (fighter.slide <= 0) fighter.slide = -SLIDE_REST;
  } else {
    fighter.slide = Math.min(0, fighter.slide + dt);
    // A practice bot does not slide either.
    if (input.slide && !fighter.bot && fighter.slide === 0 && fighter.z <= 0) {
      // The way it is going, or the way it faces when it stands still.
      const [sx, sy] = length < 0.01 ? [Math.cos(input.aim), Math.sin(input.aim)] : [input.x / length, input.y / length];
      Object.assign(fighter, { sx, sy, slide: SLIDE_TIME * here.slide });
    }
  }
  const sliding = fighter.slide > 0;
  const [dx, dy] = sliding ? [fighter.sx, fighter.sy] : [input.x, input.y];
  if (sliding) length = 1;
  if (length < 0.01) return true;
  const pace = sliding ? SLIDE_SPEED : WEAPONS[fighter.weapon].move * (input.sprint ? SPRINT : 1);
  const step = (SPEED * pace * dt) / Math.max(1, length);
  // A player on a roof with no rail can walk off it; a bot knows better.
  const open = here.edge && !fighter.bot;
  // One way at a time, so a fighter slides along a wall instead of sticking to it.
  if (!inWall(fighter.x + dx * step, fighter.y, BODY, open)) fighter.x += dx * step;
  if (!inWall(fighter.x, fighter.y + dy * step, BODY, open)) fighter.y += dy * step;
  if (fighter.x >= 0 && fighter.x <= ARENA.w && fighter.y >= 0 && fighter.y <= ARENA.h) return true;
  // Left where it went over, which is still a place the other browsers accept.
  fighter.x = Math.min(ARENA.w, Math.max(0, fighter.x));
  fighter.y = Math.min(ARENA.h, Math.max(0, fighter.y));
  return false;
}

function fly(world: World, shot: Shot, dt: number, owned: ReadonlySet<string>, events: ShowdownEvent[]): boolean {
  const weapon = ARMS[shot.weapon];
  const nx = shot.x + shot.vx * dt;
  const ny = shot.y + shot.vy * dt;
  if (inWall(nx, ny, SHOT_SIZE)) {
    if (shot.bounces <= 0) return false;
    shot.bounces -= 1;
    // Whichever way alone runs into the wall is the way that turns back.
    if (inWall(nx, shot.y, SHOT_SIZE)) shot.vx = -shot.vx;
    else shot.vy = -shot.vy;
    return true;
  }
  shot.x = nx;
  shot.y = ny;
  shot.left -= weapon.speed * dt;
  const struck = world.fighters.find(
    // A shot flies under a fighter who has jumped high enough; not on the bouncy castle, where nobody could be hit at all.
    (fighter) => fighter.team !== shot.team && fighter.hp > 0 && (here.bounce || fighter.z < CLEAR) && Math.hypot(fighter.x - nx, fighter.y - ny) < BODY + SHOT_SIZE,
  );
  if (!struck) return shot.left > 0;
  events.push({ kind: 'hit', x: nx, y: ny });
  if (weapon.blast === 0) hurt(struck, weapon.damage, owned, events);
  return false;
}

/**
 * One step of the match. `inputs` and `owned` name the fighters this browser moves and hurts;
 * the others only stand where they were last put. The `fire` events are the ones to send on.
 */
export function stepWorld(
  world: World,
  dt: number,
  inputs: ReadonlyMap<string, Input>,
  owned: ReadonlySet<string>,
  random: () => number,
): ShowdownEvent[] {
  here = MAPS[world.map];
  const events: ShowdownEvent[] = [];
  for (const fighter of world.fighters) {
    if (!owned.has(fighter.id) || fighter.gone) continue;
    if (fighter.hp <= 0) {
      fighter.respawn -= dt;
      if (fighter.respawn <= 0) {
        // A player comes back at home, unless that would be straight into an enemy's gun.
        const spot = fighter.bot || homeWatched(world, fighter) ? freshSpot(world, fighter, random) : fighter.home;
        Object.assign(fighter, spot, GROUNDED, { hp: fighter.maxHp, safe: SAFE_TIME, cooldown: 0, toss: 0, sides: SIDES[fighter.side].count });
      }
      continue;
    }
    fighter.safe = Math.max(0, fighter.safe - dt);
    fighter.cooldown = Math.max(0, fighter.cooldown - dt);
    const input = inputs.get(fighter.id);
    leap(fighter, input?.jump === true, dt);
    if (!input) continue;
    if (!walk(fighter, input, dt)) {
      knockOut(fighter, events);
      continue;
    }
    fighter.aim = input.aim;
    fighter.toss = Math.max(0, fighter.toss - dt);
    /** Fires or throws, and gives the wait until the next. */
    const shoot = (arm: ArmId): number => {
      const a = input.aim + (random() * 2 - 1) * ARMS[arm].spread;
      // Rounded as it is sent, so the shot flies the same here as in every other browser.
      const fire: Fire = { by: fighter.id, weapon: arm, x: Math.round(fighter.x), y: Math.round(fighter.y), a: Math.round(a * 100) / 100 };
      events.push({ kind: 'fire', fire });
      applyFire(world, fire, owned, events);
      return ARMS[arm].cooldown;
    };
    if (input.toss && fighter.toss <= 0 && fighter.sides > 0) {
      fighter.sides -= 1;
      fighter.toss = shoot(fighter.side);
    }
    if (input.fire && fighter.cooldown <= 0) fighter.cooldown = shoot(fighter.weapon);
  }
  world.smokes = world.smokes.filter((smoke) => (smoke.left -= dt) > 0);
  world.shots = world.shots.filter((shot) => {
    const flying = fly(world, shot, dt, owned, events);
    if (flying) return true;
    if (ARMS[shot.weapon].blast > 0) explode(world, shot, owned, events);
    if (shot.weapon === 'smoke') {
      // Every browser flies the bomb itself, so every browser has the cloud in the same place.
      world.smokes.push({ x: shot.x, y: shot.y, left: SMOKE_TIME });
      events.push({ kind: 'smoke', x: shot.x, y: shot.y });
    }
    return false;
  });
  return events;
}

/** What a bot remembers between steps: which way it circles its enemy, and the corner it last walked to (-1 is none). */
export interface Bot {
  side: 1 | -1;
  corner: number;
}
export const createBot = (random: () => number): Bot => ({ side: random() < 0.5 ? 1 : -1, corner: -1 });

/** Just off every corner of every wall of a map: the places a bot walks to when a wall is in its way. */
const cornersOf = (map: MapId): { x: number; y: number }[] =>
  MAPS[map].walls.flatMap((wall) =>
    [0, 1].flatMap((i) => [0, 1].map((j) => ({ x: wall.x + (i ? wall.w + 26 : -26), y: wall.y + (j ? wall.h + 26 : -26) }))),
  );
const CORNERS = Object.fromEntries(MAP_IDS.map((map) => [map, cornersOf(map)])) as Record<MapId, { x: number; y: number }[]>;
/**
 * A practice bot: walks at the nearest enemy until it is in reach and can see them, then circles and shoots.
 * shortcut: its way round a wall is the one corner that brings it nearest, not a whole path; enough for walls that stand apart like these, a maze would need real path-finding.
 */
export function botInput(world: World, me: Fighter, bot: Bot, dt: number, random: () => number): Input {
  here = MAPS[world.map];
  let foe: Fighter | null = null;
  for (const fighter of world.fighters) {
    if (fighter.team === me.team || fighter.hp <= 0) continue;
    if (!foe || Math.hypot(fighter.x - me.x, fighter.y - me.y) < Math.hypot(foe.x - me.x, foe.y - me.y)) foe = fighter;
  }
  if (!foe) return { x: 0, y: 0, aim: me.aim, fire: false };
  const weapon = WEAPONS[me.weapon];
  const far = Math.max(1, Math.hypot(foe.x - me.x, foe.y - me.y));
  // A bot does not shoot at what it cannot see through smoke.
  const shoots = far < (weapon.speed > 0 ? weapon.range * 0.75 : weapon.range) && clearLine(me.x, me.y, foe.x, foe.y, SHOT_SIZE) && sees(world, me.x, me.y, foe.x, foe.y);
  if (random() < dt * 0.4) bot.side = bot.side === 1 ? -1 : 1;
  let to: { x: number; y: number } = foe;
  if (shoots || clearLine(me.x, me.y, foe.x, foe.y, BODY)) {
    bot.corner = -1;
  } else {
    let least = Infinity;
    for (const [i, corner] of CORNERS[world.map].entries()) {
      const there = Math.hypot(corner.x - me.x, corner.y - me.y);
      // Not back to the corner it has just come from, or it would walk to and fro.
      if (there < 8) bot.corner = i;
      if (i === bot.corner || !clearLine(me.x, me.y, corner.x, corner.y, BODY)) continue;
      // A corner the enemy cannot be reached from is still a step, but a worse one.
      const cost = there + Math.hypot(foe.x - corner.x, foe.y - corner.y) + (clearLine(corner.x, corner.y, foe.x, foe.y, BODY) ? 0 : 400);
      if (cost < least) [least, to] = [cost, corner];
    }
  }
  const dx = to.x - me.x;
  const dy = to.y - me.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  // Towards the enemy, or sideways round them once they can be shot.
  return {
    x: shoots ? (-dy / length) * bot.side : dx / length,
    y: shoots ? (dx / length) * bot.side : dy / length,
    // A little off, so a bot can be out-played.
    aim: Math.atan2(foe.y - me.y, foe.x - me.x) + (random() - 0.5) * 0.3,
    fire: shoots,
  };
}

// ---------------------------------------------------------------- what is sent between browsers

/** A fighter's place and health, as short text: x, y, aim in hundredths, health, knock-outs, the match it belongs to, and how high it is. */
export const packState = (fighter: Fighter, round: number): string =>
  [Math.round(fighter.x), Math.round(fighter.y), Math.round(fighter.aim * 100), Math.round(fighter.hp), fighter.deaths, round, Math.round(fighter.z)].join(',');

export interface FighterState {
  x: number;
  y: number;
  aim: number;
  hp: number;
  deaths: number;
  round: number;
  z: number;
}
/**
 * Null for anything that is not whole numbers inside the arena: another browser's word is not trusted.
 * The height is left out by a browser that still runs the game from before there was jumping.
 */
export function unpackState(text: unknown): FighterState | null {
  if (typeof text !== 'string' || !/^-?\d+(,-?\d+){5,6}$/.test(text)) return null;
  const [x, y, aim, hp, deaths, round, z = 0] = text.split(',').map(Number) as [number, number, number, number, number, number, number?];
  if (x < 0 || x > ARENA.w || y < 0 || y > ARENA.h || hp < 0 || deaths < 0 || z < 0 || z > 999) return null;
  return { x, y, aim: aim / 100, hp, deaths, round, z };
}

export const packFire = (fire: Fire): string =>
  [ARM_IDS.indexOf(fire.weapon), fire.x, fire.y, Math.round(fire.a * 100)].join(',');

export function unpackFire(by: string, text: unknown): Fire | null {
  if (typeof text !== 'string' || !/^\d(,-?\d+){3}$/.test(text)) return null;
  const [w, x, y, a] = text.split(',').map(Number) as [number, number, number, number];
  const weapon = ARM_IDS[w];
  if (!weapon || x < 0 || x > ARENA.w || y < 0 || y > ARENA.h) return null;
  return { by, weapon, x, y, a: a / 100 };
}

/** A seat in a room: the name to show, the team, the weapon, and what to throw (a grenade, for a seat from before there was a choice). */
export interface RoomPlayer {
  n: string;
  t: Team;
  w: WeaponId;
  s: SideId;
}
/** A room of friends, as the database holds it under `showdown/<code>`. */
export interface Room {
  host: string;
  mode: ModeId;
  /** The host's choice. A room from before there were maps is on the arena. */
  map: MapId;
  /** `play` while a match is on. `round` goes up by one with every match. */
  state: 'lobby' | 'play';
  round: number;
  p: Record<string, RoomPlayer>;
}

/** Null when the room is gone or makes no sense; seats that make no sense are left out. */
export function readRoom(meta: unknown, players: unknown): Room | null {
  const { host, mode, map, state, round } = (meta ?? {}) as Record<string, unknown>;
  if (typeof host !== 'string' || !MODE_IDS.includes(mode as ModeId) || typeof round !== 'number') return null;
  const p: Record<string, RoomPlayer> = {};
  for (const [uid, seat] of Object.entries((players ?? {}) as Record<string, Record<string, unknown> | null>)) {
    const { n, t, w, s } = seat ?? {};
    if (!(t === 0 || t === 1) || !WEAPON_IDS.includes(w as WeaponId)) continue;
    p[uid] = { n: typeof n === 'string' ? n : '', t, w: w as WeaponId, s: SIDE_IDS.includes(s as SideId) ? (s as SideId) : 'grenade' };
  }
  return { host, mode: mode as ModeId, map: MAP_IDS.includes(map as MapId) ? (map as MapId) : 'arena', state: state === 'play' ? 'play' : 'lobby', round, p };
}
