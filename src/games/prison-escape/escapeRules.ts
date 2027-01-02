/**
 * Prison Escape — the rules: day and night, the guards, what can be picked up and made, and what every
 * spot in the prison does for the thirteen ways out (TACTICS). Plain data stepped by `stepGame`; the
 * scene shows the events it returns. No Phaser, no Three.js, no words: only message keys.
 *
 * Nothing here tells the player what to do. A spot only has a name; pressing it tells more.
 *
 * Called by: ./PrisonEscapeScene.ts, ./escapeWorld3d.ts, ./escapeStore.ts
 * Tested by: ./escapeRules.test.ts
 */
import type { MessageKey } from '../../i18n';
import type { DashKind } from './escapeDash';
import { collide, metres, nextStep, PICKUPS, sees, STAFF, zoneAt, type AreaId, type ItemId, type Point } from './escapeMap';

/** The ways out, in the order of the index, each with how many steps it has. */
export const TACTICS = {
  cop: 4,
  head: 4,
  boat: 4,
  laundry: 3,
  spoon: 3,
  sewer: 3,
  balloon: 3,
  dog: 3,
  seesaw: 3,
  parcel: 3,
  blackout: 3,
  heli: 3,
  inspector: 3,
} as const;
export type TacticId = keyof typeof TACTICS;
export const TACTIC_IDS = Object.keys(TACTICS) as readonly TacticId[];

/** How long a day and a night are, in seconds, and how far into the night the guard looks at your bed. */
export const DAY = 150;
export const NIGHT = 130;
export const CHECK_AT = 24;
/** Nightfall: this long to get back to your cell before being out of it is a crime. */
const GRACE = 12;
export const ALARM = 75;
const BLACKOUT = 45;
/** How long the van or the post keeps you waiting. */
export const PICKED_UP = 8;
/** The helicopter: when it comes after the flare, and when it gives up. */
export const HELI_COMES = 8;
const HELI_GOES = 34;
export const HEARTS = 3;
const WALK = 3.4;
const RUN = 5.7;
const GUARD_WALK = 1.7;
const GUARD_RUN = 4.5;
const BODY = 0.38;
const REACH = 2.4;
const PUNCH = { reach: 2, every: 0.42, stun: 0.5 };
/** How long a guard stays down, and how long he looks for you once he has lost you. */
const OUT_FOR = 45;
const GIVES_UP = 4;
/** The seesaw: a hand that swings from 0 to 1 and back, and the part of it that lands you on the hay. */
export const SWING = { time: 1.5, from: 0.66, to: 0.88 };
export const QUESTIONS = 3;

export type Outfit = 'stripes' | 'guard' | 'inspector';

export interface Guard {
  readonly area: AreaId;
  /** Where he walks, and which of those places is next. One place only: he stays there. */
  readonly route: readonly Point[];
  leg: number;
  /** Seconds he still stands looking round. */
  wait: number;
  x: number;
  y: number;
  turn: number;
  mode: 'patrol' | 'chase' | 'out';
  /** 0 nothing, 1 he is sure. */
  alert: number;
  /** Seconds since he last saw you in a chase, and where that was. */
  lost: number;
  last: Point;
  hp: number;
  stun: number;
  cooldown: number;
  /** Seconds he stays down. */
  out: number;
  /** His uniform is gone. */
  bare: boolean;
  /** The owner of the prison: he shouts for the others instead of running after you. */
  readonly boss: boolean;
  /** On his way to look at your bed. */
  checking: boolean;
}

export type GameEvent =
  | { kind: 'say'; text: MessageKey; n?: number }
  | { kind: 'got'; item: ItemId; made: boolean }
  | { kind: 'step'; tactic: TacticId; step: number }
  | { kind: 'spotted' | 'hurt' | 'punch' | 'hit' | 'caught' | 'quiz' | 'travel' }
  | { kind: 'dash'; dash: DashKind }
  | { kind: 'escaped'; tactic: TacticId };

export interface Game {
  night: boolean;
  /** Seconds since this day or night began. */
  time: number;
  days: number;
  me: Point & { area: AreaId; turn: number; hearts: number; rest: number; punch: number; moving: number };
  outfit: Outfit;
  items: Map<ItemId, number>;
  /** Which of PICKUPS are gone from their places. */
  taken: Set<number>;
  guards: Guard[];
  /** Seconds that every guard knows where you are. */
  hunt: number;
  /** Seconds the fire bell still rings, and whether it has rung tonight. */
  alarm: number;
  rung: boolean;
  /** Seconds the power is still off. */
  dark: number;
  hidden: 'cart' | 'post' | null;
  waited: number;
  /** The fake head lies in the bed; the guard has looked tonight; and he fell for it. */
  head: boolean;
  checked: boolean;
  fooled: boolean;
  /** What stays done, even after being caught. */
  dug: number;
  unscrewed: boolean;
  drilled: boolean;
  socks: boolean;
  plank: boolean;
  fed: boolean;
  hole: boolean;
  called: boolean;
  /** Seconds since the flare, or null. */
  heli: number | null;
  /** What is being held down right now: which spot, and how much of it is done. */
  work: { spot: string; done: number } | null;
  /** The seesaw's hand, in seconds, while it swings. */
  swing: number | null;
  /** The question the guard at the front door is asking. */
  quiz: number | null;
  /** The last, fast part of a way out, and which one that is. */
  dash: { kind: DashKind; tactic: TacticId } | null;
  escaped: TacticId | null;
  events: GameEvent[];
}

export interface Input {
  ahead: number;
  right: number;
  run: boolean;
  turn: number;
  /** The use key: pressed just now, and held. */
  tap: boolean;
  hold: boolean;
  punch: boolean;
}

/** What a spot does if you use it now. */
interface Act {
  /** Seconds the key must be held. Without it a press is enough. */
  hold?: number;
  /** A guard who sees this comes at once, whatever you wear. */
  sneaky?: boolean;
  do(): void;
}
export interface Spot extends Point {
  readonly id: string;
  /** What the spot is called. */
  readonly name: MessageKey;
  /** For something big: how far its edge is from its middle. */
  readonly wide?: number;
  readonly act: Act;
}

const at = (c: number, r: number): Point => ({ x: metres(c), y: metres(r) });
const CELL_HOME = { ...at(2, 2), area: 'prison' as const, turn: Math.PI / 2 };
/** Where the guard stands to look at your bed, and where they all meet when the bell rings. */
const CELL_DOOR = at(2, 5);
const MUSTER = at(18, 18);

function guard(area: AreaId, route: readonly (readonly [number, number])[], boss = false): Guard {
  const places = route.map(([c, r]) => at(c, r));
  return {
    area, route: places, boss, leg: 0, wait: 0, ...places[0]!, turn: Math.PI / 2, mode: 'patrol', alert: 0, lost: 0,
    last: places[0]!, hp: 3, stun: 0, cooldown: 0, out: 0, bare: false, checking: false,
  };
}

function createGuards(): Guard[] {
  return [
    guard('prison', [[14, 5], [23, 6], [33, 5], [22, 5], [2, 5]]),
    guard('prison', [[17, 8], [9, 6], [10, 10], [9, 6], [3, 9], [3, 6], [28, 6], [28, 10], [22, 9]]),
    guard('prison', [[18, 18], [11, 18], [3, 17], [7, 13], [19, 14], [22, 17]]),
    guard('prison', [[33, 11]]),
    guard('prison', [[19, 1]], true),
    guard('roof', [[13, 6], [7, 5], [3, 6], [7, 3], [12, 2]]),
  ];
}

export function createGame(): Game {
  return {
    night: false, time: 0, days: 1,
    me: { ...CELL_HOME, hearts: HEARTS, rest: 0, punch: 0, moving: 0 },
    outfit: 'stripes', items: new Map(), taken: new Set(), guards: createGuards(),
    hunt: 0, alarm: 0, rung: false, dark: 0, hidden: null, waited: 0, head: false, checked: false, fooled: false,
    dug: 0, unscrewed: false, drilled: false, socks: false, plank: false, fed: false, hole: false, called: false, heli: null,
    work: null, swing: null, quiz: null, dash: null, escaped: null, events: [],
  };
}

// ---------------------------------------------------------------- small words

export const has = (g: Game, item: ItemId, n = 1): boolean => (g.items.get(item) ?? 0) >= n;
const say = (g: Game, text: MessageKey, n?: number): void => void g.events.push({ kind: 'say', text, n });
const mark = (g: Game, tactic: TacticId, step: number): void => void g.events.push({ kind: 'step', tactic, step });

function lose(g: Game, item: ItemId, n = 1): void {
  const left = (g.items.get(item) ?? 0) - n;
  if (left > 0) g.items.set(item, left);
  else g.items.delete(item);
}

function gain(g: Game, item: ItemId, made = false): void {
  g.items.set(item, (g.items.get(item) ?? 0) + 1);
  g.events.push({ kind: 'got', item, made });
  if (item === 'socks') mark(g, 'laundry', 0);
  if (item === 'sheet' && has(g, 'sheet', 3)) mark(g, 'balloon', 0);
  if (item === 'spoon') mark(g, 'spoon', 0);
}

/** You come out looking into the new place, not at the wall behind you. */
function travel(g: Game, area: AreaId, to: Point, turn = Math.PI / 2): void {
  Object.assign(g.me, { area, x: to.x, y: to.y, turn });
  g.events.push({ kind: 'travel' });
}

function hunted(g: Game, seconds: number, text: MessageKey): void {
  g.hunt = Math.max(g.hunt, seconds);
  say(g, text);
}

/** Out! The last step of a way out is always the getting out itself. */
export function escape(g: Game, tactic: TacticId): void {
  mark(g, tactic, TACTICS[tactic] - 1);
  g.escaped = tactic;
  g.dash = null;
  g.events.push({ kind: 'escaped', tactic });
}

function dash(g: Game, kind: DashKind, tactic: TacticId): void {
  g.dash = { kind, tactic };
  g.events.push({ kind: 'dash', dash: kind });
}

function nightfall(g: Game): void {
  Object.assign(g, { night: true, time: 0, checked: false, fooled: false, rung: false });
  say(g, 'escape.say.night');
}

function morning(g: Game): void {
  Object.assign(g, { night: false, time: 0, days: g.days + 1, checked: false, fooled: false });
  for (const one of g.guards) one.checking = false;
  // Nobody may find it, so you take it out of the bed again.
  if (g.head) g.items.set('head', 1);
  g.head = false;
  say(g, 'escape.say.morning');
}

/** Back to the cell, with everything you carried gone to where it came from. What you have dug, opened or arranged stays. */
export function caught(g: Game): void {
  Object.assign(g, {
    outfit: 'stripes', items: new Map(), taken: new Set(), guards: createGuards(), hunt: 0, alarm: 0, dark: 0, hidden: null,
    head: false, heli: null, work: null, swing: null, quiz: null, dash: null,
  });
  Object.assign(g.me, CELL_HOME, { hearts: HEARTS, rest: 0 });
  Object.assign(g, { night: false, time: 0, days: g.days + 1, checked: false, fooled: false });
  g.events.push({ kind: 'caught' });
}

function hurt(g: Game): void {
  g.me.hearts -= 1;
  g.me.rest = 0;
  g.events.push({ kind: 'hurt' });
  if (g.me.hearts <= 0) caught(g);
}

// ---------------------------------------------------------------- making things

const RECIPES: readonly { readonly makes: ItemId; readonly parts: Partial<Record<ItemId, number>>; readonly step: readonly [TacticId, number] }[] = [
  { makes: 'head', parts: { ball: 1, mop: 1, paint: 1 }, step: ['head', 0] },
  { makes: 'moustache', parts: { brush: 1, glue: 1 }, step: ['inspector', 0] },
  { makes: 'parcel', parts: { box: 1, tape: 1 }, step: ['parcel', 0] },
  { makes: 'balloon', parts: { sheet: 3, basket: 1, burner: 1 }, step: ['balloon', 1] },
];

/** A table to make things on: the first thing you have all the parts for, or a feeling for how far off you are. */
function craft(g: Game): Act {
  let near = Infinity;
  for (const { makes, parts, step } of RECIPES) {
    const needs = Object.entries(parts) as [ItemId, number][];
    const missing = needs.reduce((sum, [item, n]) => sum + Math.max(0, n - (g.items.get(item) ?? 0)), 0);
    if (missing === 0) {
      return {
        hold: 1.6,
        do() {
          for (const [item, n] of needs) lose(g, item, n);
          gain(g, makes, true);
          mark(g, ...step);
        },
      };
    }
    if (needs.some(([item]) => has(g, item))) near = Math.min(near, missing);
  }
  return { do: () => (near < Infinity ? say(g, 'escape.say.craftMore', near) : say(g, 'escape.say.craftNone')) };
}

// ---------------------------------------------------------------- the spots

const talk = (g: Game, text: MessageKey, n?: number): Act => ({ do: () => say(g, text, n) });

/** Every spot that is always there. What it does depends on the time, what you carry and what you have done. */
const SPOTS: readonly { readonly id: string; readonly area: AreaId; readonly c: number; readonly r: number; readonly wide?: number; act(g: Game): Act | null }[] = [
  {
    id: 'bed', area: 'prison', c: 3, r: 1.3,
    act(g) {
      if (g.head) return talk(g, 'escape.say.bedFull');
      if (g.hunt > 0 || g.guards.some((one) => one.mode === 'chase')) return talk(g, 'escape.say.noSleep');
      if (g.night && has(g, 'head')) {
        return {
          do() {
            lose(g, 'head');
            g.head = true;
            mark(g, 'head', 1);
            say(g, 'escape.say.headIn');
          },
        };
      }
      return { do: () => (g.night ? morning(g) : nightfall(g)) };
    },
  },
  {
    id: 'poster', area: 'prison', c: 0.6, r: 2,
    act(g) {
      if (g.dug >= 1) return { hold: 1, sneaky: true, do: () => escape(g, 'spoon') };
      if (!has(g, 'spoon')) return talk(g, 'escape.say.poster');
      return {
        hold: 14,
        sneaky: true,
        do() {
          g.dug = 1;
          mark(g, 'spoon', 1);
          say(g, 'escape.say.dug');
        },
      };
    },
  },
  {
    id: 'vent', area: 'prison', c: 2, r: 0.9,
    act(g) {
      if (!g.night) return talk(g, 'escape.say.ventDay');
      if (!g.head) return talk(g, 'escape.say.ventEmpty');
      if (!g.fooled) return talk(g, 'escape.say.ventWait');
      return { hold: 1.5, sneaky: true, do: () => dash(g, 'climb', 'head') };
    },
  },
  { id: 'table', area: 'prison', c: 3.1, r: 3, act: craft },
  { id: 'workbench', area: 'prison', c: 17, r: 9.6, act: craft },
  {
    id: 'fuse', area: 'prison', c: 0.8, r: 6,
    act(g) {
      if (g.dark > 0) return talk(g, 'escape.say.fuseOff');
      if (!has(g, 'bucket')) return talk(g, 'escape.say.fuse');
      if (!g.night) return talk(g, 'escape.say.fuseDay');
      return {
        sneaky: true,
        do() {
          g.dark = BLACKOUT;
          mark(g, 'blackout', 0);
          say(g, 'escape.say.dark');
        },
      };
    },
  },
  {
    id: 'alarm', area: 'prison', c: 24, r: 4.8,
    act(g) {
      if (!g.night) return talk(g, 'escape.say.alarmDay');
      if (g.rung) return talk(g, 'escape.say.alarmAgain');
      return {
        do() {
          Object.assign(g, { alarm: ALARM, rung: true, hunt: 0 });
          // With a fire on, nobody looks into beds.
          g.checked = true;
          for (const one of g.guards) {
            one.checking = false;
            if (one.mode !== 'chase' || one.area !== 'prison') continue;
            one.mode = 'patrol';
            one.alert = 0;
          }
          mark(g, 'boat', 0);
          say(g, 'escape.say.alarm');
        },
      };
    },
  },
  {
    id: 'crack', area: 'prison', c: 0.7, r: 9.5,
    act(g) {
      if (!g.drilled) {
        if (!has(g, 'drill')) return talk(g, 'escape.say.crack');
        if (g.alarm <= 0) return { do: () => hunted(g, 14, 'escape.say.loud') };
        return {
          hold: 4,
          do() {
            g.drilled = true;
            mark(g, 'boat', 1);
            say(g, 'escape.say.drilled');
          },
        };
      }
      if (g.alarm <= 0) return talk(g, 'escape.say.beachSeen');
      return { do: () => travel(g, 'beach', at(13, 4), Math.PI) };
    },
  },
  { id: 'crack', area: 'beach', c: 14.3, r: 4, act: (g) => ({ do: () => travel(g, 'prison', at(1.3, 9.5), 0) }) },
  {
    id: 'shore', area: 'beach', c: 5.4, r: 4,
    act(g) {
      const missing = Math.max(0, 3 - (g.items.get('wood') ?? 0)) + (has(g, 'rope') ? 0 : 1);
      if (missing) return talk(g, 'escape.say.shore', missing);
      return {
        hold: 3,
        do() {
          mark(g, 'boat', 2);
          dash(g, 'sail', 'boat');
        },
      };
    },
  },
  {
    id: 'cart', area: 'prison', c: 4.4, r: 9.2,
    act(g) {
      if (!g.socks && has(g, 'socks')) {
        return {
          do() {
            lose(g, 'socks');
            g.socks = true;
            mark(g, 'laundry', 1);
            say(g, 'escape.say.socks');
          },
        };
      }
      if (g.night) return talk(g, 'escape.say.cartNight');
      return { sneaky: true, do: () => hide(g, 'cart') };
    },
  },
  {
    id: 'post', area: 'prison', c: 33.5, r: 1.1,
    act(g) {
      if (!has(g, 'parcel')) return talk(g, 'escape.say.post');
      if (g.night) return talk(g, 'escape.say.postNight');
      return {
        sneaky: true,
        do() {
          if (has(g, 'stamps')) mark(g, 'parcel', 1);
          hide(g, 'post');
        },
      };
    },
  },
  {
    id: 'manhole', area: 'prison', c: 10.5, r: 9,
    act(g) {
      if (!g.unscrewed) {
        if (!has(g, 'wrench')) return talk(g, 'escape.say.bolts');
        return {
          hold: 3,
          sneaky: true,
          do() {
            g.unscrewed = true;
            mark(g, 'sewer', 0);
            say(g, 'escape.say.unscrewed');
          },
        };
      }
      if (!has(g, 'peg')) return talk(g, 'escape.say.stink');
      return {
        sneaky: true,
        do() {
          mark(g, 'sewer', 1);
          travel(g, 'sewer', at(1, 1));
          say(g, 'escape.say.sewer');
        },
      };
    },
  },
  { id: 'ladder', area: 'sewer', c: 1, r: 0.8, act: (g) => ({ do: () => travel(g, 'prison', at(10.5, 9.8)) }) },
  { id: 'grate', area: 'sewer', c: 17, r: 0.8, act: (g) => ({ hold: 1, do: () => escape(g, 'sewer') }) },
  {
    id: 'mirror', area: 'prison', c: 7.9, r: 9.2,
    act(g) {
      if (!has(g, 'suit') || !has(g, 'moustache')) return talk(g, 'escape.say.mirror');
      if (g.outfit === 'inspector') return talk(g, 'escape.say.mirrorFine');
      return {
        hold: 1.6,
        do() {
          g.outfit = 'inspector';
          mark(g, 'inspector', 1);
          say(g, 'escape.say.inspector');
        },
      };
    },
  },
  {
    id: 'door', area: 'prison', c: 33.5, r: 14.3,
    act(g) {
      if (g.night) return talk(g, 'escape.say.doorNight');
      if (g.outfit === 'guard') return talk(g, 'escape.say.doorGuard');
      if (g.outfit === 'stripes') return { do: () => hunted(g, 8, 'escape.say.doorStripes') };
      return {
        do() {
          g.quiz = 0;
          g.events.push({ kind: 'quiz' });
        },
      };
    },
  },
  {
    id: 'warden', area: 'prison', c: 19, r: 1,
    act(g) {
      if (g.outfit === 'stripes') return { do: () => hunted(g, 12, 'escape.say.wardenShout') };
      if (g.outfit === 'inspector') return talk(g, 'escape.say.wardenInspector');
      if (has(g, 'key')) return talk(g, 'escape.say.wardenGo');
      return {
        do() {
          gain(g, 'key', true);
          mark(g, 'cop', 2);
          say(g, 'escape.say.wardenKey');
        },
      };
    },
  },
  {
    id: 'radio', area: 'prison', c: 27, r: 1,
    act(g) {
      if (g.called) return talk(g, 'escape.say.calledAlready');
      return {
        hold: 2,
        sneaky: true,
        do() {
          g.called = true;
          mark(g, 'heli', 0);
          say(g, 'escape.say.called');
        },
      };
    },
  },
  {
    id: 'car', area: 'prison', c: 28, r: 18, wide: 1.2,
    act(g) {
      if (!has(g, 'key')) return talk(g, 'escape.say.car');
      return { do: () => dash(g, 'drive', 'cop') };
    },
  },
  {
    id: 'dog', area: 'prison', c: 21, r: 20,
    act(g) {
      if (!g.fed) {
        if (!has(g, 'sausages')) return { do: () => hunted(g, 5, 'escape.say.bark') };
        return {
          do() {
            lose(g, 'sausages');
            g.fed = true;
            mark(g, 'dog', 0);
            say(g, 'escape.say.fed');
          },
        };
      }
      if (g.hole) return talk(g, 'escape.say.dogDone');
      if (!has(g, 'ball')) return talk(g, 'escape.say.dogBored');
      return {
        do() {
          lose(g, 'ball');
          g.hole = true;
          mark(g, 'dog', 1);
          say(g, 'escape.say.dogDug');
        },
      };
    },
  },
  {
    id: 'hole', area: 'prison', c: 17, r: 21.2,
    act: (g) => (g.hole ? { hold: 1.5, sneaky: true, do: () => escape(g, 'dog') } : null),
  },
  {
    id: 'barrel', area: 'prison', c: 9, r: 15,
    act(g) {
      if (!g.plank) {
        if (!has(g, 'plank')) return talk(g, 'escape.say.barrel');
        return {
          sneaky: true,
          do() {
            lose(g, 'plank');
            g.plank = true;
            mark(g, 'seesaw', 0);
            say(g, 'escape.say.plank');
          },
        };
      }
      if (!has(g, 'weights')) return talk(g, 'escape.say.seesaw');
      if (g.swing === null) {
        return {
          sneaky: true,
          do() {
            g.swing = 0;
            mark(g, 'seesaw', 1);
            say(g, 'escape.say.swing');
          },
        };
      }
      return { sneaky: true, do: () => jump(g) };
    },
  },
  {
    id: 'fence', area: 'prison', c: 11, r: 21.2,
    act(g) {
      if (g.dark <= 0) {
        return {
          do() {
            say(g, 'escape.say.zap');
            hurt(g);
          },
        };
      }
      if (!has(g, 'pliers')) return talk(g, 'escape.say.fence');
      return {
        hold: 3,
        sneaky: true,
        do() {
          mark(g, 'blackout', 1);
          dash(g, 'run', 'blackout');
        },
      };
    },
  },
  { id: 'ladder', area: 'prison', c: 13, r: 12.8, act: (g) => ({ sneaky: true, do: () => travel(g, 'roof', at(2, 1.3)) }) },
  { id: 'ladder', area: 'roof', c: 2, r: 0.8, act: (g) => ({ do: () => travel(g, 'prison', at(13, 13.4)) }) },
  {
    id: 'edge', area: 'roof', c: 8, r: 7.3,
    act(g) {
      if (!has(g, 'balloon')) return talk(g, 'escape.say.edge');
      return { hold: 3, do: () => dash(g, 'balloon', 'balloon') };
    },
  },
  {
    id: 'helipad', area: 'roof', c: 14, r: 4,
    act(g) {
      if (g.heli !== null) return g.heli < HELI_COMES ? talk(g, 'escape.say.heliWait') : { do: () => dash(g, 'heli', 'heli') };
      if (!has(g, 'flare')) return talk(g, 'escape.say.helipad');
      if (!g.called) return talk(g, 'escape.say.flareNo');
      return {
        do() {
          lose(g, 'flare');
          g.heli = 0;
          mark(g, 'heli', 1);
          say(g, 'escape.say.flare');
        },
      };
    },
  },
];

/** How high the seesaw's hand is: 0 to 1 and back. */
export const swingAt = (seconds: number): number => 1 - Math.abs(1 - ((seconds / SWING.time) % 2));

function jump(g: Game): void {
  const power = swingAt(g.swing ?? 0);
  g.swing = null;
  if (power >= SWING.from && power <= SWING.to) return escape(g, 'seesaw');
  if (power < SWING.from) return say(g, 'escape.say.low');
  say(g, 'escape.say.high');
  hurt(g);
}

function hide(g: Game, where: 'cart' | 'post'): void {
  g.hidden = where;
  g.waited = 0;
  say(g, 'escape.say.hidden');
}

/** The van or the post is here. */
function pickedUp(g: Game): void {
  const where = g.hidden;
  g.hidden = null;
  if (where === 'post') {
    if (has(g, 'stamps')) return escape(g, 'parcel');
    Object.assign(g.me, CELL_HOME);
    g.events.push({ kind: 'travel' });
    return say(g, 'escape.say.returned');
  }
  if (g.socks) return escape(g, 'laundry');
  hunted(g, 10, 'escape.say.sniffed');
}

/** All that can be used right now in the area you are in, with things lying about and guards lying down. */
export function spotsOf(g: Game): Spot[] {
  const { area } = g.me;
  const spots: Spot[] = [];
  for (const { id, area: where, c, r, wide, act } of SPOTS) {
    const now = where === area ? act(g) : null;
    if (now) spots.push({ id, name: `escape.spot.${id}` as MessageKey, ...at(c, r), wide, act: now });
  }
  for (const [i, [item, where, c, r]] of PICKUPS.entries()) {
    if (where !== area || g.taken.has(i)) continue;
    spots.push({
      id: `take${i}`,
      name: `escape.item.${item}`,
      ...at(c, r),
      act: {
        do() {
          g.taken.add(i);
          gain(g, item);
        },
      },
    });
  }
  for (const [i, one] of g.guards.entries()) {
    if (one.area !== area || one.mode !== 'out' || one.bare) continue;
    spots.push({
      id: `guard${i}`,
      name: 'escape.spot.guard',
      x: one.x,
      y: one.y,
      act: {
        hold: 1.6,
        do() {
          one.bare = true;
          one.out = Infinity;
          g.outfit = 'guard';
          mark(g, 'cop', 1);
          say(g, 'escape.say.uniform');
        },
      },
    });
  }
  return spots;
}

const angle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const toward = (from: Point, to: Point): number => Math.atan2(to.y - from.y, to.x - from.x);

/** What the use key would use: the nearest spot in front of you. */
export function reachable(g: Game): Spot | null {
  if (g.hidden) return null;
  let best: Spot | null = null;
  let least = Infinity;
  for (const spot of spotsOf(g)) {
    const away = far(g.me, spot) - (spot.wide ?? 0);
    const side = Math.abs(angle(toward(g.me, spot) - g.me.turn));
    if (away > REACH || (side > 1 && away > 0.5)) continue;
    // Looking straight at something counts for more than standing a little nearer to it.
    const score = away + side * 1.5;
    if (score < least) [best, least] = [spot, score];
  }
  return best;
}

// ---------------------------------------------------------------- what the guards think

/** Whether you have no business being where you are, dressed as you are. */
export function trespassing(g: Game): boolean {
  const zone = zoneAt(g.me.area, g.me.x, g.me.y);
  if (zone === 'c' || g.outfit === 'guard' || g.me.area === 'beach' || g.me.area === 'sewer') return false;
  if (g.outfit === 'inspector' && !g.night) return false;
  return (g.night && g.time > GRACE) || STAFF.has(zone);
}

/** How far a guard sees: less at night, and hardly at all without power. */
export const sightOf = (g: Game): number => (g.dark > 0 ? 3.5 : g.night ? 8.5 : 12);

function seesMe(g: Game, one: Guard): boolean {
  if (g.hidden || one.area !== g.me.area || one.mode === 'out') return false;
  const away = far(one, g.me);
  return away < sightOf(g) && Math.abs(angle(toward(one, g.me) - one.turn)) < 0.95 && sees(one.area, one, g.me);
}

function spot(g: Game, one: Guard): void {
  one.alert = 0;
  if (one.boss) {
    hunted(g, 10, 'escape.say.wardenSaw');
    return;
  }
  Object.assign(one, { mode: 'chase', lost: 0, last: { x: g.me.x, y: g.me.y }, checking: false });
  g.events.push({ kind: 'spotted' });
}

function walk(one: Guard, to: Point, speed: number, dt: number): void {
  const direct = one.mode === 'chase' && far(one, to) < 6 && sees(one.area, one, to);
  const next = direct ? to : nextStep(one.area, one, to);
  const heading = toward(one, next);
  one.turn += angle(heading - one.turn) * Math.min(1, dt * 7);
  const step = Math.min(speed * dt, far(one, next));
  one.x += Math.cos(heading) * step;
  one.y += Math.sin(heading) * step;
  collide(one.area, one, BODY);
}

function stepGuard(g: Game, one: Guard, dt: number): void {
  one.stun = Math.max(0, one.stun - dt);
  one.cooldown = Math.max(0, one.cooldown - dt);
  if (one.mode === 'out') {
    one.out -= dt;
    if (one.out <= 0) Object.assign(one, { mode: 'patrol', hp: 3, alert: 0 });
    return;
  }
  const mustering = g.alarm > 0 && one.area === 'prison' && !one.boss;
  const seen = seesMe(g, one);
  const known = g.hunt > 0 && one.area === g.me.area && !g.hidden && !one.boss;
  if (one.mode === 'chase') {
    if (seen || known) {
      one.lost = 0;
      one.last = { x: g.me.x, y: g.me.y };
    } else one.lost += dt;
    if (one.lost > GIVES_UP) Object.assign(one, { mode: 'patrol', alert: 0.3, wait: 1 });
    else if (one.stun <= 0) {
      walk(one, one.last, GUARD_RUN, dt);
      if (!g.hidden && one.area === g.me.area && far(one, g.me) < 1.15 && one.cooldown <= 0) {
        one.cooldown = 1.4;
        one.stun = 0.5;
        hurt(g);
      }
    }
    return;
  }
  if (known && !mustering) return spot(g, one);
  if (seen && trespassing(g)) {
    one.alert += dt * (2.4 - (1.7 * far(one, g.me)) / sightOf(g));
    if (one.alert >= 1) return spot(g, one);
    // He stops and stares.
    one.turn += angle(toward(one, g.me) - one.turn) * Math.min(1, dt * 5);
    return;
  }
  one.alert = Math.max(0, one.alert - dt * 0.35);
  if (mustering) return walk(one, MUSTER, GUARD_RUN * 0.9, dt);
  if (one.checking) {
    if (far(one, CELL_DOOR) > 0.4) return walk(one, CELL_DOOR, GUARD_WALK * 1.6, dt);
    one.turn += angle(-Math.PI / 2 - one.turn) * Math.min(1, dt * 6);
    one.wait += dt;
    if (one.wait > 2.2) lookAtBed(g, one);
    return;
  }
  if (one.route.length === 1) {
    if (far(one, one.route[0]!) > 0.3) return walk(one, one.route[0]!, GUARD_WALK, dt);
    // He turns from one side to the other: the owner of the prison likes his window.
    one.wait += dt;
    const side = Math.sin(one.wait * 0.45) * (one.boss ? 1.9 : 1.1);
    one.turn += angle(-Math.PI / 2 + side + (one.boss ? Math.PI : 0) - one.turn) * Math.min(1, dt * 2);
    return;
  }
  if (one.wait > 0) {
    one.wait -= dt;
    one.turn += Math.sin(one.wait * 2.4) * dt * 1.3;
    return;
  }
  const next = one.route[one.leg]!;
  if (far(one, next) > 0.5) return walk(one, next, GUARD_WALK, dt);
  one.leg = (one.leg + 1) % one.route.length;
  one.wait = 1.4;
}

/** The guard at your cell door looks at your bed. */
function lookAtBed(g: Game, one: Guard): void {
  Object.assign(one, { checking: false, wait: 0 });
  g.checked = true;
  if (g.head) {
    g.fooled = true;
    mark(g, 'head', 2);
    say(g, 'escape.say.fooled');
  } else if (g.me.area === 'prison' && zoneAt('prison', g.me.x, g.me.y) === 'c') say(g, 'escape.say.checked');
  else hunted(g, 20, 'escape.say.missing');
}

function punch(g: Game): void {
  const { me } = g;
  me.punch = PUNCH.every;
  g.events.push({ kind: 'punch' });
  const near = g.guards
    .filter((one) => one.area === me.area && one.mode !== 'out' && far(one, me) < PUNCH.reach && Math.abs(angle(toward(me, one) - me.turn)) < 0.9)
    .sort((a, b) => far(a, me) - far(b, me))[0];
  if (!near) return;
  g.events.push({ kind: 'hit' });
  if (near.boss) return hunted(g, 15, 'escape.say.wardenDodge');
  // One who does not see it coming goes down at once.
  const surprised = near.mode !== 'chase' && !seesMe(g, near);
  near.hp -= surprised ? 3 : 1;
  near.stun = PUNCH.stun;
  const push = toward(me, near);
  near.x += Math.cos(push) * 0.5;
  near.y += Math.sin(push) * 0.5;
  collide(near.area, near, BODY);
  if (near.hp > 0) {
    if (near.mode !== 'chase') spot(g, near);
    return;
  }
  Object.assign(near, { mode: 'out', out: OUT_FOR, alert: 0, checking: false });
  mark(g, 'cop', 0);
  say(g, 'escape.say.ko');
}

/** An answer to the guard at the front door. */
export function answer(g: Game, right: boolean): void {
  if (g.quiz === null) return;
  if (!right) {
    g.quiz = null;
    g.outfit = 'stripes';
    lose(g, 'moustache');
    return hunted(g, 14, 'escape.say.quizWrong');
  }
  g.quiz += 1;
  if (g.quiz < QUESTIONS) return;
  g.quiz = null;
  escape(g, 'inspector');
}

// ---------------------------------------------------------------- a moment in prison

function use(g: Game, input: Input, dt: number): void {
  if (g.hidden) {
    if (input.tap) g.hidden = null;
    return;
  }
  const found = reachable(g);
  if (!found || (!input.hold && !input.tap)) {
    // Digging is slow work, and what is dug stays dug.
    g.work = null;
    return;
  }
  const { act } = found;
  if (act.sneaky && (input.tap || g.work)) {
    const witness = g.guards.find((one) => one.mode === 'patrol' && seesMe(g, one) && !(g.alarm > 0 && one.area === 'prison'));
    if (witness) spot(g, witness);
  }
  if (!act.hold) {
    if (input.tap) act.do();
    return;
  }
  if (g.work?.spot !== found.id) {
    // One thing done is not the start of the next: the key must be pressed again.
    if (!input.tap) return;
    g.work = { spot: found.id, done: found.id === 'poster' && g.dug < 1 ? g.dug : 0 };
  }
  g.work.done += dt / act.hold;
  if (found.id === 'poster' && g.dug < 1) g.dug = Math.min(0.999, g.work.done);
  if (g.work.done < 1) return;
  g.work = null;
  act.do();
}

/** Time goes by, whatever you do. */
function stepClock(g: Game, dt: number): void {
  g.time += dt;
  if (g.time >= (g.night ? NIGHT : DAY)) {
    if (g.night) morning(g);
    else nightfall(g);
  }
  g.hunt = Math.max(0, g.hunt - dt);
  if (g.dark > 0) {
    g.dark -= dt;
    if (g.dark <= 0) say(g, 'escape.say.light');
  }
  if (g.alarm > 0) {
    g.alarm -= dt;
    if (g.alarm <= 0) {
      if (g.me.area === 'beach') return caught(g);
      say(g, 'escape.say.alarmOver');
    }
  }
  if (g.heli !== null) {
    const before = g.heli;
    g.heli += dt;
    if (before < HELI_COMES && g.heli >= HELI_COMES) say(g, 'escape.say.heli');
    if (g.heli > HELI_GOES) {
      g.heli = null;
      g.taken.delete(PICKUPS.findIndex(([item]) => item === 'flare'));
      say(g, 'escape.say.heliGone');
    }
  }
  if (g.night && !g.checked && g.time > CHECK_AT) {
    const checker = g.guards[0];
    if (!checker || checker.mode === 'out') g.checked = true;
    else if (checker.mode === 'patrol' && !checker.checking) Object.assign(checker, { checking: true, wait: 0 });
  }
}

/** One step of the prison, `dt` seconds long. Returns everything that has happened since the last step, to be shown. */
export function stepGame(g: Game, input: Input, dt: number): GameEvent[] {
  if (!g.escaped && !g.dash && g.quiz === null) advance(g, input, dt);
  const { events } = g;
  g.events = [];
  return events;
}

function advance(g: Game, input: Input, dt: number): void {
  const { me } = g;
  stepClock(g, dt);
  if (g.hidden) {
    g.waited += dt;
    me.moving = 0;
    if (g.waited > PICKED_UP) pickedUp(g);
  } else {
    me.turn = input.turn;
    const long = Math.max(1, Math.hypot(input.ahead, input.right));
    const speed = input.run ? RUN : WALK;
    const [ahead, right] = [(input.ahead / long) * speed, (input.right / long) * speed];
    me.moving = Math.hypot(ahead, right);
    me.x += (Math.cos(me.turn) * ahead - Math.sin(me.turn) * right) * dt;
    me.y += (Math.sin(me.turn) * ahead + Math.cos(me.turn) * right) * dt;
    collide(me.area, me, BODY);
  }
  me.punch = Math.max(0, me.punch - dt);
  if (g.swing !== null) {
    g.swing += dt;
    if (reachable(g)?.id !== 'barrel') g.swing = null;
  }
  // A heart comes back after a while in peace.
  me.rest += dt;
  if (me.hearts < HEARTS && me.rest > 12) Object.assign(me, { hearts: me.hearts + 1, rest: 0 });
  use(g, input, dt);
  if (input.punch && me.punch <= 0 && !g.hidden) punch(g);
  for (const one of g.guards) {
    stepGuard(g, one, dt);
    // Caught: these are not the guards of a moment ago.
    if (g.events.some(({ kind }) => kind === 'caught' || kind === 'escaped')) break;
  }
}
