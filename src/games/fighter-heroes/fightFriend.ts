/**
 * Fighter Heroes — a fight against a friend in another browser. The one who made the room is the host:
 * their browser runs the rules and sends the fight as it stands many times a second. The guest's sends
 * which way they walk and what they press, and shows what comes back, eased from one picture to the next.
 * So the two never disagree, and the price is that the guest's moves start one round trip later.
 *
 * Every message says everything its sender has to say, so one that is lost is made good by the next.
 * Nothing that arrives is trusted to make sense (`readWord`). No Phaser and no Firebase here, so the
 * whole flow is tested. friendTable.ts carries the messages.
 *
 * Called by: ./FighterHeroesScene.ts
 * Tested by: ./fightFriend.test.ts
 */
import type { MessageKey } from '../../i18n';
import type { StreamTable, TableEvents } from '../../networking/friendTable';
import {
  ACTIONS,
  FIGHTER_IDS,
  PHASES,
  SPECIAL_IDS,
  STATES,
  createMatch,
  type Action,
  type Blast,
  type FightEvent,
  type Fighter,
  type FighterId,
  type Input,
  type Match,
  type Phase,
  type SpecialId,
  type State,
} from './fightRules';

/** Messages a second in a fight, by the direct link and through the database; and seconds between them outside one. */
const DIRECT_RATE = 30;
const DATABASE_RATE = 10;
const IDLE_EVERY = 1;
/** After this many seconds without a word the fight waits, so nobody is hit while their connection is away. */
export const QUIET = 2;
/** A connection that is back within this many seconds has cost nothing. */
export const AWAY = 20;
/**
 * How quickly the picture goes to where the host says things are, for how many seconds after a message
 * things are taken to go on as they were, and how far off is a jump rather than a walk.
 */
const EASE = 18;
const AHEAD = 0.15;
const JUMP = 2.5;
/** More presses than anyone makes between two messages. */
const MAX_PRESSES = 10;

const KINDS: readonly FightEvent['kind'][] = ['fight', 'round', 'done', 'hit', 'parry', 'grab', 'uncarried', 'free', 'ko', 'swing', 'special', 'choose', 'jump', 'pull', 'swap'];
const BLASTS: readonly Blast['kind'][] = ['fire', 'water', 'giant', 'earth', 'nebula', 'zombie', 'dragon', 'mouse', 'blackhole'];
/** What the picture needs to know of a fighter, and of a blast. */
const SHOWN = ['x', 'y', 'z', 'walked', 'face', 'hp', 'energy', 't', 'len', 'landed', 'side', 'burn', 'swapWait', 'tailWait'] as const;
const BLAST_SHOWN = ['x', 'z', 'dx', 'dz', 't', 'hits'] as const;
/** Where something is: the picture goes there in steps. A blast has only some of these. */
const EASED = ['x', 'y', 'z', 'walked', 'face'] as const;
type Spot = Record<(typeof EASED)[number], number>;

type Who = 0 | 1;
/** The fight as it stands: `f` is each fighter and `b` each blast as a row, `e` is what has happened since the last one. */
interface Shot {
  ids: [FighterId, FighterId];
  home: FighterId;
  round: number;
  wins: [number, number];
  phase: Phase;
  t: number;
  winner: Who | null;
  f: [State, SpecialId, ...number[]][];
  b: [Blast['kind'], Who, ...number[]][];
  e: FightEvent[];
  /** Who has to say which special they want. */
  ask: Who | null;
}
export interface Word {
  /** Counts the sender's messages, and the fights there have been. */
  n: number;
  g: number;
  /** The sender's fighter, and whether they are ready for the next fight. */
  id: FighterId;
  ok: boolean;
  /** From the host. */
  shot?: Shot;
  /** From the guest: the way they walk, their presses, and the special they were asked for (null: none after all). */
  go?: [number, number, ...Action[]];
  pick?: SpecialId | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isWho = (value: unknown): value is Who => value === 0 || value === 1;
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T);
const numbers = (value: unknown, count: number): value is number[] => Array.isArray(value) && value.length === count && value.every(Number.isFinite);
const count = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

function isShot(value: unknown): value is Shot {
  if (!isObject(value)) return false;
  const { ids, home, round, wins, phase, t, winner, f, b, e, ask } = value;
  return (
    Array.isArray(ids) && ids.length === 2 && ids.every((id) => oneOf(FIGHTER_IDS, id)) &&
    oneOf(FIGHTER_IDS, home) && count(round) && numbers(wins, 2) && oneOf(PHASES, phase) && Number.isFinite(t) &&
    (winner === null || isWho(winner)) && (ask === null || isWho(ask)) &&
    Array.isArray(f) && f.length === 2 &&
    f.every((row) => Array.isArray(row) && oneOf(STATES, row[0]) && oneOf(SPECIAL_IDS, row[1]) && numbers(row.slice(2), SHOWN.length)) &&
    Array.isArray(b) && b.length <= 20 &&
    b.every((row) => Array.isArray(row) && oneOf(BLASTS, row[0]) && isWho(row[1]) && numbers(row.slice(2), BLAST_SHOWN.length)) &&
    Array.isArray(e) && e.length <= 99 && e.every((event) => isObject(event) && oneOf(KINDS, event.kind) && (event.who === undefined || isWho(event.who)))
  );
}

/** What the friend's browser sent, or null if it makes no sense. */
export function readWord(raw: unknown): Word | 'bye' | null {
  let value: unknown;
  try {
    value = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  if (value.bye === true) return 'bye';
  const { n, g, id, ok, shot, go, pick } = value;
  if (!count(n) || !count(g) || !oneOf(FIGHTER_IDS, id) || typeof ok !== 'boolean') return null;
  if (shot !== undefined && !isShot(shot)) return null;
  if (go !== undefined && !(Array.isArray(go) && numbers(go.slice(0, 2), 2) && go.slice(2).every((action) => oneOf(ACTIONS, action)))) return null;
  if (pick !== undefined && pick !== null && !oneOf(SPECIAL_IDS, pick)) return null;
  return { n, g, id, ok, shot, go: go as Word['go'], pick };
}

/** A millimetre, or a thousandth of a second, is near enough. */
const write = (word: Word): string => JSON.stringify(word, (_key, value: unknown) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value));

/** What a fight against a friend needs from the scene. */
export interface FriendHost {
  /** The friend came, went, or chose: `state`, `reason`, `friendReady`. */
  changed(): void;
  /** A fight starts, in the home of `home`. */
  begin(match: Match, home: FighterId): void;
}

export class FriendFight {
  state: 'waiting' | 'here' | 'gone' = 'waiting';
  /** Why there is no friend, when they never came. */
  reason: MessageKey | null = null;
  name = '';
  /** This player made the room, and is the first of the two fighters. */
  host = false;
  ready = false;
  friendReady = false;
  /** Who has to say which special they want. The fight stands still until they do. */
  ask: Who | null = null;
  private me: FighterId = 'fire';
  private friend: FighterId = 'fire';
  /** Where the host wants to fight: null is anywhere. */
  private map: FighterId | null = null;
  private home: FighterId = 'fire';
  /** Counts the fights, so that being ready for the last one does not start the next. */
  private g = 0;
  private match: Match | null = null;
  /** For the guest: where the host last said each fighter and blast is, and the time before. The match itself is on its way there. */
  private goals = new Map<object, { to: Partial<Spot>; was: Partial<Spot> }>();
  /** The fight's clock in that message, and how long since the one before. */
  private told = 0;
  private gap = 0;
  private events: FightEvent[] = [];

  /** The guest's controls: on the host what has come in, on the guest what is still to be sent. */
  private way: [number, number] = [0, 0];
  private presses: Action[] = [];
  private pick: SpecialId | null | undefined;

  private sent = 0;
  private seen = -1;
  private due = 0;
  /** Seconds since the friend's last message, and since they were last connected. */
  private quiet = 0;
  private missing = 0;
  private absent = false;
  private readonly scene: FriendHost;
  private readonly table: StreamTable;

  constructor(code: string | null, scene: FriendHost, connect: (code: string | null, events: TableEvents) => StreamTable) {
    this.scene = scene;
    this.table = connect(code, {
      failed: (reason) => {
        this.reason = reason;
        this.end();
      },
      seated: (name, host) => {
        this.name = name;
        this.host = host;
        this.state = 'here';
        scene.changed();
      },
      message: (raw) => this.receive(readWord(raw)),
      present: (here) => (this.absent = !here),
    });
  }

  /** Nothing has come from the friend for a while. */
  get waiting(): boolean {
    return this.quiet > QUIET;
  }

  get stopped(): boolean {
    return this.waiting || this.ask !== null;
  }

  /** Ready for the next fight, with this fighter; the host says where it is, or null for anywhere. */
  setReady(me: FighterId, map: FighterId | null = null): void {
    this.me = me;
    this.map = map;
    this.ready = true;
    this.due = 0;
    this.start();
  }

  notReady(): void {
    this.ready = false;
    this.due = 0;
  }

  leave(): void {
    if (this.state === 'here') this.table.send('{"bye":true}');
    this.state = 'gone';
    this.table.leave();
  }

  private end(): void {
    if (this.state === 'gone') return;
    this.state = 'gone';
    this.table.leave();
    this.scene.changed();
  }

  private start(): void {
    if (!this.host || !this.ready || !this.friendReady) return;
    this.g++;
    this.home = this.map ?? FIGHTER_IDS[Math.floor(Math.random() * FIGHTER_IDS.length)];
    this.begin(this.me, this.friend);
  }

  private begin(one: FighterId, two: FighterId): void {
    this.ready = this.friendReady = false;
    this.ask = null;
    this.events = [];
    this.presses = [];
    this.pick = undefined;
    this.due = 0;
    this.goals.clear();
    this.match = createMatch(one, two);
    this.scene.begin(this.match, this.home);
  }

  // ---------------------------------------------------------------- each frame

  /** Counts the silence, sends what is due, and on the guest's side moves the picture on. `mine` is the guest's controls. */
  tick(dt: number, mine?: Input): void {
    if (this.state !== 'here') return;
    this.quiet += dt;
    this.missing = this.absent ? this.missing + dt : 0;
    if (this.missing > AWAY) return this.end();
    if (!this.host) {
      if (mine) {
        this.way = [mine.x, mine.z];
        this.presses.push(...mine.press);
      }
      this.ease(dt);
    }
    this.due -= dt;
    // A press does not wait for its turn.
    if (this.due > 0 && (this.host || this.presses.length === 0)) return;
    const fighting = this.match !== null && this.match.phase !== 'done';
    this.due = fighting ? 1 / (this.table.isDirect() ? DIRECT_RATE : DATABASE_RATE) : IDLE_EVERY;
    this.tell();
  }

  private tell(): void {
    const word: Word = { n: this.sent++, g: this.g, id: this.me, ok: this.ready };
    if (this.host && this.match) word.shot = this.shoot(this.match);
    else if (this.match) Object.assign(word, { go: [...this.way, ...this.presses.slice(0, MAX_PRESSES)], pick: this.pick });
    this.table.stream(write(word));
    if (this.host) this.events = [];
    else this.presses = [];
  }

  private shoot({ fighters, blasts, round, wins, phase, t, winner }: Match): Shot {
    return {
      ids: [fighters[0].id, fighters[1].id],
      home: this.home,
      round,
      wins,
      phase,
      t,
      winner,
      f: fighters.map((f): Shot['f'][number] => [f.state, f.uses, ...SHOWN.map((key) => f[key])]),
      b: blasts.map((b): Shot['b'][number] => [b.kind, b.owner, ...BLAST_SHOWN.map((key) => b[key])]),
      e: this.events,
      ask: this.ask,
    };
  }

  private receive(word: Word | 'bye' | null): void {
    if (!word || this.state !== 'here') return;
    if (word === 'bye') return this.end();
    this.quiet = 0;
    // A press is a press, even when it comes after a later message.
    if (this.host && word.go && word.g === this.g) {
      this.presses = [...this.presses, ...(word.go.slice(2) as Action[])].slice(0, MAX_PRESSES);
    }
    if (word.n <= this.seen) return;
    this.seen = word.n;
    if (this.host) this.fromGuest(word);
    else if (word.shot) this.fromHost(word.g, word.shot);
    const was = this.friendReady;
    this.friend = word.id;
    this.friendReady = word.ok && word.g === this.g;
    if (this.friendReady === was) return;
    this.start();
    this.scene.changed();
  }

  // ---------------------------------------------------------------- the host's side

  private fromGuest({ g, go, pick }: Word): void {
    if (!go || g !== this.g) return;
    this.way = [go[0], go[1]];
    // Said again in every message until the host has heard it, so only the first counts.
    if (this.ask !== 1 || pick === undefined) return;
    this.ask = null;
    this.presses = pick ? ['special'] : [];
    this.pick = pick;
  }

  /** The guest's controls since the last step of the rules. */
  theirs(): Input {
    const input: Input = { x: this.way[0], z: this.way[1], press: this.presses, pick: this.pick ?? undefined };
    this.presses = [];
    this.pick = undefined;
    return input;
  }

  /** Something that happened in the fight, for the guest to see and hear as well. */
  saw(event: FightEvent): void {
    this.events.push(event);
    if (event.kind === 'choose') this.ask = event.who;
  }

  /** This player says which special, or null for none after all. */
  answer(id: SpecialId | null): void {
    if (this.host) this.ask = null;
    else this.pick = id;
  }

  /** This player has to choose a special, and has not yet. */
  get asksMe(): boolean {
    return this.ask === (this.host ? 0 : 1) && (this.host || this.pick === undefined);
  }

  // ---------------------------------------------------------------- the guest's side

  private fromHost(g: number, shot: Shot): void {
    if (g > this.g) {
      this.g = g;
      this.home = shot.home;
      this.begin(...shot.ids);
    }
    const m = this.match;
    if (!m || g !== this.g) return;
    const { round, wins, phase, t, winner, f, b } = shot;
    // A new round, or the two have traded places: nobody walked there.
    if (m.round !== round || shot.e.some(({ kind }) => kind === 'swap')) this.goals.clear();
    const told = m.round === round && m.phase === phase ? this.told : t;
    Object.assign(m, { round, wins, phase, t, winner });
    if (shot.ask !== 1) this.pick = undefined;
    this.ask = shot.ask;
    this.events.push(...shot.e);

    const old = this.goals;
    this.goals = new Map();
    /** Puts what `row` says into `shown`, but for where it is: it goes there in steps, unless that is a jump. */
    const aim = <T extends Fighter | Blast>(shown: T, keys: readonly (keyof T)[], row: readonly unknown[]): void => {
      const { x, z } = shown;
      const here: Partial<Spot> = Object.fromEntries(EASED.filter((key) => key in shown).map((key) => [key, (shown as Partial<Spot>)[key]]));
      for (const [i, key] of keys.entries()) shown[key] = row[i + 2] as T[typeof key];
      const to: Partial<Spot> = { ...(shown as Partial<Spot>) };
      const was = old.get(shown)?.to;
      const jump = !was || Math.hypot(shown.x - x, shown.z - z) > JUMP;
      if (!jump) Object.assign(shown, here);
      this.goals.set(shown, { to, was: jump ? to : was });
    };
    for (const [i, fighter] of m.fighters.entries()) {
      [fighter.state, fighter.uses] = f[i];
      aim(fighter, SHOWN, f[i]);
    }
    // The picture knows a blast by its object, so the same blast stays the same object.
    const blasts = [...m.blasts];
    m.blasts = b.map((row) => {
      const i = blasts.findIndex((it) => it.kind === row[0] && it.dx === row[4] && it.dz === row[5]);
      const blast = i < 0 ? ({ kind: row[0], owner: row[1] } as Blast) : blasts.splice(i, 1)[0];
      aim(blast, BLAST_SHOWN, row);
      return blast;
    });
    this.gap = t - told;
    this.told = t;
  }

  /** What has happened since the last frame. */
  news(): FightEvent[] {
    const { events } = this;
    this.events = [];
    return events;
  }

  private ease(dt: number): void {
    const { match: m } = this;
    if (!m) return;
    const share = 1 - Math.exp(-dt * EASE);
    // Until the next message everything goes on as it was going.
    const ahead = this.gap > 0 ? Math.min(this.quiet, AHEAD) / this.gap : 0;
    for (const [shown, { to, was }] of this.goals) {
      const at = shown as Partial<Spot>;
      for (const key of EASED) {
        const [from, goal, last] = [at[key], to[key], was[key]];
        if (from === undefined || goal === undefined || last === undefined) continue;
        const turn = goal - from;
        const off = key === 'face' ? Math.atan2(Math.sin(turn), Math.cos(turn)) : turn + (goal - last) * ahead;
        // All the way in the end, so that someone who has stopped walking stands still.
        at[key] = from + (Math.abs(off) < 0.004 ? off : off * share);
      }
    }
    if (this.stopped || this.quiet > 0.3) return;
    // Between two messages the moves go on by themselves.
    m.t += dt;
    for (const it of [...m.fighters, ...m.blasts]) it.t += dt;
  }
}
