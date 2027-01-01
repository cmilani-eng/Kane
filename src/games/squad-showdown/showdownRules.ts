/**
 * Squad Showdown — the rules of the team shooter: the five weapons, the team sizes, the arena, and
 * one step of a match. The fight is decided flat on the arena floor (x across, y down, angles turning
 * from x towards y); showdownWorld3d.ts shows it in first person. No Phaser and no network in here.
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
  slingshot: { damage: 20, cooldown: 0.32, speed: 700, range: 760, spread: 0.03, blast: 0, bounces: 2, move: 1.1 },
  // Hurts everybody near where it lands, its owner too; slow to fly, slow to reload, heavy to carry.
  rpg: { damage: 65, cooldown: 2, speed: 430, range: 900, spread: 0, blast: 115, bounces: 0, move: 0.8 },
  // A wall of bullets up close; they scatter, fall short, and the gun is the heaviest of all.
  minigun: { damage: 8, cooldown: 0.07, speed: 900, range: 560, spread: 0.13, blast: 0, bounces: 0, move: 0.65 },
};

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
/** The same from both ends, so neither team has the better side. */
export const WALLS: readonly Rect[] = [
  { x: 760, y: 380, w: 80, h: 240 },
  { x: 380, y: 180, w: 200, h: 50 },
  { x: 1020, y: 180, w: 200, h: 50 },
  { x: 380, y: 770, w: 200, h: 50 },
  { x: 1020, y: 770, w: 200, h: 50 },
  { x: 300, y: 440, w: 50, h: 120 },
  { x: 1250, y: 440, w: 50, h: 120 },
];

export const SPEED = 230;
export const BODY = 18;
export const SHOT_SIZE = 5;
export const HEALTH = 100;
/** The first team to knock the other out this many times wins. */
export const KILLS_TO_WIN = 10;
export const RESPAWN_TIME = 3;
/** Nothing hurts a fighter for this long after it comes back, so nobody is shot where they appear. */
export const SAFE_TIME = 1.5;
const SWING_ARC = 1.1;

export interface Fighter {
  readonly id: string;
  readonly team: Team;
  readonly weapon: WeaponId;
  /** Where it starts, and where a player comes back to. */
  readonly home: { readonly x: number; readonly y: number };
  /** A practice bot, which comes back somewhere new each time. */
  readonly bot: boolean;
  readonly maxHp: number;
  x: number;
  y: number;
  aim: number;
  /** 0 is knocked out. */
  hp: number;
  /** How many times it was knocked out: the other team's points. */
  deaths: number;
  /** Seconds until it may shoot again, until it comes back, and until it can be hurt. Counted by its owner only. */
  cooldown: number;
  respawn: number;
  safe: number;
  /** Its player left the match: it stays down, and its knock-outs still count. */
  gone: boolean;
}

/** A pull of the trigger, as it is sent to the other browsers: who, with what, from where, which way. */
export interface Fire {
  readonly by: string;
  readonly weapon: WeaponId;
  readonly x: number;
  readonly y: number;
  readonly a: number;
}

export interface Shot {
  readonly by: string;
  readonly team: Team;
  readonly weapon: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How much further it flies. */
  left: number;
  bounces: number;
}

export interface World {
  fighters: Fighter[];
  shots: Shot[];
}

export interface Input {
  /** Which way to walk; any length. */
  x: number;
  y: number;
  aim: number;
  fire: boolean;
}

export type ShowdownEvent =
  | { kind: 'fire'; fire: Fire }
  | { kind: 'hit'; x: number; y: number }
  | { kind: 'boom'; x: number; y: number; r: number }
  | { kind: 'out'; id: string };

export interface Seat {
  id: string;
  team: Team;
  weapon: WeaponId;
  bot?: boolean;
}

/**
 * A match with everybody at their own end. The smaller team gets the health the bigger one has
 * between them, so one against five is hard but fair.
 */
export function createWorld(seats: readonly Seat[]): World {
  const size = [0, 1].map((team) => seats.filter((seat) => seat.team === team).length);
  const placed = [0, 0];
  const fighters = seats.map(({ id, team, weapon, bot = false }): Fighter => {
    const home = { x: team === 0 ? 90 : ARENA.w - 90, y: (ARENA.h * ++placed[team]!) / (size[team]! + 1) };
    const maxHp = Math.round(HEALTH * Math.max(1, size[1 - team]! / size[team]!));
    const aim = team === 0 ? 0 : Math.PI;
    return { id, team, weapon, home, bot, maxHp, ...home, aim, hp: maxHp, deaths: 0, cooldown: 0, respawn: 0, safe: SAFE_TIME, gone: false };
  });
  return { fighters, shots: [] };
}

/** This player and, only in practice, bots to fill the mode. Bots get any weapon. */
export function practiceSeats(mode: ModeId, weapon: WeaponId, random: () => number): Seat[] {
  const [mine, theirs] = teamSizes(mode);
  const any = (): WeaponId => WEAPON_IDS[Math.floor(random() * WEAPON_IDS.length)]!;
  return [
    { id: 'me', team: 0, weapon },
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

const inWall = (x: number, y: number, pad: number): boolean =>
  x < pad ||
  y < pad ||
  x > ARENA.w - pad ||
  y > ARENA.h - pad ||
  WALLS.some((wall) => x > wall.x - pad && x < wall.x + wall.w + pad && y > wall.y - pad && y < wall.y + wall.h + pad);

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

function hurt(fighter: Fighter, damage: number, owned: ReadonlySet<string>, events: ShowdownEvent[]): void {
  if (!owned.has(fighter.id) || fighter.hp <= 0 || fighter.safe > 0) return;
  fighter.hp = Math.max(0, fighter.hp - damage);
  if (fighter.hp > 0) return;
  fighter.deaths += 1;
  fighter.respawn = RESPAWN_TIME;
  events.push({ kind: 'out', id: fighter.id });
}

/** An explosion spares the shooter's team mates, not the shooter. */
function explode(world: World, shot: Shot, owned: ReadonlySet<string>, events: ShowdownEvent[]): void {
  const { blast, damage } = WEAPONS[shot.weapon];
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
  const weapon = WEAPONS[fire.weapon];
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

function walk(fighter: Fighter, input: Input, dt: number): void {
  const length = Math.hypot(input.x, input.y);
  if (length < 0.01) return;
  const step = (SPEED * WEAPONS[fighter.weapon].move * dt) / Math.max(1, length);
  // One way at a time, so a fighter slides along a wall instead of sticking to it.
  if (!inWall(fighter.x + input.x * step, fighter.y, BODY)) fighter.x += input.x * step;
  if (!inWall(fighter.x, fighter.y + input.y * step, BODY)) fighter.y += input.y * step;
}

function fly(world: World, shot: Shot, dt: number, owned: ReadonlySet<string>, events: ShowdownEvent[]): boolean {
  const weapon = WEAPONS[shot.weapon];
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
    (fighter) => fighter.team !== shot.team && fighter.hp > 0 && Math.hypot(fighter.x - nx, fighter.y - ny) < BODY + SHOT_SIZE,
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
  const events: ShowdownEvent[] = [];
  for (const fighter of world.fighters) {
    if (!owned.has(fighter.id) || fighter.gone) continue;
    if (fighter.hp <= 0) {
      fighter.respawn -= dt;
      if (fighter.respawn <= 0) {
        // A player comes back at home, unless that would be straight into an enemy's gun.
        const spot = fighter.bot || homeWatched(world, fighter) ? freshSpot(world, fighter, random) : fighter.home;
        Object.assign(fighter, spot, { hp: fighter.maxHp, safe: SAFE_TIME, cooldown: 0 });
      }
      continue;
    }
    fighter.safe = Math.max(0, fighter.safe - dt);
    fighter.cooldown = Math.max(0, fighter.cooldown - dt);
    const input = inputs.get(fighter.id);
    if (!input) continue;
    walk(fighter, input, dt);
    fighter.aim = input.aim;
    if (!input.fire || fighter.cooldown > 0) continue;
    const weapon = WEAPONS[fighter.weapon];
    fighter.cooldown = weapon.cooldown;
    const a = input.aim + (random() * 2 - 1) * weapon.spread;
    // Rounded as it is sent, so the shot flies the same here as in every other browser.
    const fire: Fire = { by: fighter.id, weapon: fighter.weapon, x: Math.round(fighter.x), y: Math.round(fighter.y), a: Math.round(a * 100) / 100 };
    events.push({ kind: 'fire', fire });
    applyFire(world, fire, owned, events);
  }
  world.shots = world.shots.filter((shot) => {
    const flying = fly(world, shot, dt, owned, events);
    if (!flying && WEAPONS[shot.weapon].blast > 0) explode(world, shot, owned, events);
    return flying;
  });
  return events;
}

/** What a bot remembers between steps: which way it circles its enemy, and the corner it last walked to (-1 is none). */
export interface Bot {
  side: 1 | -1;
  corner: number;
}
export const createBot = (random: () => number): Bot => ({ side: random() < 0.5 ? 1 : -1, corner: -1 });

/** Just off every corner of every wall: the places a bot walks to when a wall is in its way. */
const CORNERS = WALLS.flatMap((wall) =>
  [0, 1].flatMap((i) => [0, 1].map((j) => ({ x: wall.x + (i ? wall.w + 26 : -26), y: wall.y + (j ? wall.h + 26 : -26) }))),
);
/**
 * A practice bot: walks at the nearest enemy until it is in reach and can see them, then circles and shoots.
 * shortcut: its way round a wall is the one corner that brings it nearest, not a whole path; enough for walls that stand apart like these, a maze would need real path-finding.
 */
export function botInput(world: World, me: Fighter, bot: Bot, dt: number, random: () => number): Input {
  let foe: Fighter | null = null;
  for (const fighter of world.fighters) {
    if (fighter.team === me.team || fighter.hp <= 0) continue;
    if (!foe || Math.hypot(fighter.x - me.x, fighter.y - me.y) < Math.hypot(foe.x - me.x, foe.y - me.y)) foe = fighter;
  }
  if (!foe) return { x: 0, y: 0, aim: me.aim, fire: false };
  const weapon = WEAPONS[me.weapon];
  const far = Math.max(1, Math.hypot(foe.x - me.x, foe.y - me.y));
  const shoots = far < (weapon.speed > 0 ? weapon.range * 0.75 : weapon.range) && clearLine(me.x, me.y, foe.x, foe.y, SHOT_SIZE);
  if (random() < dt * 0.4) bot.side = bot.side === 1 ? -1 : 1;
  let to: { x: number; y: number } = foe;
  if (shoots || clearLine(me.x, me.y, foe.x, foe.y, BODY)) {
    bot.corner = -1;
  } else {
    let least = Infinity;
    for (const [i, corner] of CORNERS.entries()) {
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

/** A fighter's place and health, as short text: x, y, aim in hundredths, health, knock-outs, and the match it belongs to. */
export const packState = (fighter: Fighter, round: number): string =>
  [Math.round(fighter.x), Math.round(fighter.y), Math.round(fighter.aim * 100), Math.round(fighter.hp), fighter.deaths, round].join(',');

export interface FighterState {
  x: number;
  y: number;
  aim: number;
  hp: number;
  deaths: number;
  round: number;
}
/** Null for anything that is not six whole numbers inside the arena: another browser's word is not trusted. */
export function unpackState(text: unknown): FighterState | null {
  if (typeof text !== 'string' || !/^-?\d+(,-?\d+){5}$/.test(text)) return null;
  const [x, y, aim, hp, deaths, round] = text.split(',').map(Number) as [number, number, number, number, number, number];
  if (x < 0 || x > ARENA.w || y < 0 || y > ARENA.h || hp < 0 || deaths < 0) return null;
  return { x, y, aim: aim / 100, hp, deaths, round };
}

export const packFire = (fire: Fire): string =>
  [WEAPON_IDS.indexOf(fire.weapon), fire.x, fire.y, Math.round(fire.a * 100)].join(',');

export function unpackFire(by: string, text: unknown): Fire | null {
  if (typeof text !== 'string' || !/^\d(,-?\d+){3}$/.test(text)) return null;
  const [w, x, y, a] = text.split(',').map(Number) as [number, number, number, number];
  const weapon = WEAPON_IDS[w];
  if (!weapon || x < 0 || x > ARENA.w || y < 0 || y > ARENA.h) return null;
  return { by, weapon, x, y, a: a / 100 };
}

/** A seat in a room: the name to show, the team and the weapon. */
export interface RoomPlayer {
  n: string;
  t: Team;
  w: WeaponId;
}
/** A room of friends, as the database holds it under `showdown/<code>`. */
export interface Room {
  host: string;
  mode: ModeId;
  /** `play` while a match is on. `round` goes up by one with every match. */
  state: 'lobby' | 'play';
  round: number;
  p: Record<string, RoomPlayer>;
}

/** Null when the room is gone or makes no sense; seats that make no sense are left out. */
export function readRoom(meta: unknown, players: unknown): Room | null {
  const { host, mode, state, round } = (meta ?? {}) as Record<string, unknown>;
  if (typeof host !== 'string' || !MODE_IDS.includes(mode as ModeId) || typeof round !== 'number') return null;
  const p: Record<string, RoomPlayer> = {};
  for (const [uid, seat] of Object.entries((players ?? {}) as Record<string, Record<string, unknown> | null>)) {
    const { n, t, w } = seat ?? {};
    if ((t === 0 || t === 1) && WEAPON_IDS.includes(w as WeaponId)) p[uid] = { n: typeof n === 'string' ? n : '', t, w: w as WeaponId };
  }
  return { host, mode: mode as ModeId, state: state === 'play' ? 'play' : 'lobby', round, p };
}
