import { describe, expect, it } from 'vitest';
import { MAPS, PICKUPS, THINGS, metres, nextStep, wayLength, zoneAt, type AreaId, type ItemId, type Point } from './escapeMap';
import {
  ALARM,
  CHECK_AT,
  DAY,
  HEARTS,
  SWING,
  TACTICS,
  TACTIC_IDS,
  answer,
  caught,
  createGame,
  escape,
  has,
  reachable,
  spotsOf,
  stepGame,
  swingAt,
  trespassing,
  type Game,
  type GameEvent,
  type Input,
  type TacticId,
} from './escapeRules';
import { STORAGE_KEY, findStep, loadIndex } from './escapeStore';

const DT = 1 / 30;
const STILL: Input = { ahead: 0, right: 0, run: false, turn: 0, tap: false, hold: false, punch: false };
const at = (c: number, r: number): Point => ({ x: metres(c), y: metres(r) });

/** A player who knows every spot, walks there on foot and uses it. */
class Player {
  readonly g = createGame();
  readonly log: GameEvent[] = [];

  constructor(guards = false) {
    if (!guards) this.g.guards = [];
  }

  step(input: Partial<Input> = {}): void {
    this.log.push(...stepGame(this.g, { ...STILL, turn: this.g.me.turn, ...input }, DT));
  }

  wait(seconds: number): void {
    for (let t = 0; t < seconds; t += DT) this.step();
  }

  /** On foot to within arm's reach of a spot, looking at it. */
  goTo(id: string): void {
    for (let i = 0; i < 3000; i++) {
      const spot = spotsOf(this.g).find((one) => one.id === id);
      if (!spot) throw new Error(`no spot "${id}" here`);
      const { me } = this.g;
      const turn = Math.atan2(spot.y - me.y, spot.x - me.x);
      if (Math.hypot(spot.x - me.x, spot.y - me.y) < 1.9) {
        this.step({ turn });
        if (reachable(this.g)?.id === id) return;
      }
      const next = nextStep(me.area, me, spot);
      this.step({ turn: Math.atan2(next.y - me.y, next.x - me.x), ahead: 1, run: true });
    }
    throw new Error(`never got to "${id}"`);
  }

  /** Goes there and presses the key for as long as it takes. */
  use(...ids: string[]): void {
    for (const id of ids) {
      this.goTo(id);
      const hold = reachable(this.g)!.act.hold ?? 0;
      this.step({ tap: true, hold: true });
      for (let t = 0; t < hold + 0.1; t += DT) this.step({ hold: true });
      this.step();
    }
  }

  take(...items: ItemId[]): void {
    for (const item of items) {
      const i = PICKUPS.findIndex(([one, area], n) => one === item && area === this.g.me.area && !this.g.taken.has(n));
      this.use(`take${i}`);
      expect(this.g.taken.has(i), item).toBe(true);
    }
  }

  steps(tactic: TacticId): number[] {
    return this.log.flatMap((event) => (event.kind === 'step' && event.tactic === tactic ? [event.step] : []));
  }

  said(text: string): boolean {
    return this.log.some((event) => event.kind === 'say' && event.text === `escape.say.${text}`);
  }
}

/** How each way out is done. What ends in a dash is won here at once: escapeDash.test.ts plays those. */
const PLANS: Record<TacticId, (p: Player) => void> = {
  cop(p) {
    const officer = createGame().guards[1]!;
    Object.assign(officer, at(12, 6), { route: [at(12, 6)], turn: 0 });
    p.g.guards = [officer];
    // Up behind him.
    while (Math.hypot(officer.x - p.g.me.x, officer.y - p.g.me.y) > 1.6) {
      officer.turn = 0;
      const next = nextStep('prison', p.g.me, officer);
      p.step({ turn: Math.atan2(next.y - p.g.me.y, next.x - p.g.me.x), ahead: 1 });
    }
    p.step({ punch: true });
    expect(officer.mode).toBe('out');
    p.use('guard0', 'warden', 'car');
  },
  head(p) {
    p.g.guards = createGame().guards.slice(0, 1);
    p.take('mop', 'paint', 'ball');
    p.use('workbench', 'bed');
    expect(p.g.night).toBe(true);
    p.use('bed');
    expect(p.g.head).toBe(true);
    p.wait(CHECK_AT + 60);
    expect(p.g.fooled).toBe(true);
    p.use('vent');
  },
  boat(p) {
    p.take('drill');
    p.use('bed', 'alarm', 'crack', 'crack');
    expect(p.g.me.area).toBe('beach');
    p.take('wood', 'wood', 'wood', 'rope');
    p.use('shore');
  },
  laundry(p) {
    p.take('socks');
    p.use('cart', 'cart');
    p.wait(9);
  },
  spoon(p) {
    p.take('spoon');
    p.use('poster', 'poster');
  },
  sewer(p) {
    p.take('wrench', 'peg');
    p.use('manhole', 'manhole', 'grate');
  },
  balloon(p) {
    p.take('sheet', 'sheet', 'sheet', 'basket', 'burner');
    p.use('workbench', 'ladder', 'edge');
  },
  dog(p) {
    p.take('sausages', 'ball');
    p.use('dog', 'dog', 'hole');
  },
  seesaw(p) {
    p.take('plank', 'weights');
    p.use('barrel', 'barrel');
    while (swingAt(p.g.swing!) < (SWING.from + SWING.to) / 2) p.step();
    p.step({ tap: true });
  },
  parcel(p) {
    p.take('box', 'tape', 'stamps');
    p.use('workbench', 'post');
    p.wait(9);
  },
  blackout(p) {
    p.take('bucket', 'pliers');
    p.use('bed', 'fuse', 'fence');
  },
  heli(p) {
    p.take('flare');
    p.use('radio', 'ladder', 'helipad');
    p.wait(9);
    p.use('helipad');
  },
  inspector(p) {
    p.take('brush', 'glue', 'suit');
    p.use('workbench', 'mirror', 'door');
    for (let i = 0; i < 3; i++) answer(p.g, true);
  },
};

describe('the thirteen ways out', () => {
  it('are thirteen', () => expect(TACTIC_IDS).toHaveLength(13));

  it.each(TACTIC_IDS)('%s can be done on foot from the cell, step by step', (tactic) => {
    const p = new Player();
    PLANS[tactic](p);
    if (p.g.dash) {
      expect(p.g.dash.tactic).toBe(tactic);
      escape(p.g, tactic);
    }
    p.step();
    expect(p.g.escaped).toBe(tactic);
    // Every step of the index is found on the way, and in order.
    expect(p.steps(tactic)).toEqual(Array.from({ length: TACTICS[tactic] }, (_, i) => i));
  });

  it('leaves time to spare on the beach before the fire bell stops', () => {
    const p = new Player();
    PLANS.boat(p);
    expect(p.g.dash?.kind).toBe('sail');
    expect(p.g.alarm).toBeGreaterThan(ALARM * 0.25);
  });

  it('leaves time to cut the fence before the light is back', () => {
    const p = new Player();
    PLANS.blackout(p);
    expect(p.g.dash?.kind).toBe('run');
    expect(p.g.dark).toBeGreaterThan(8);
  });
});

describe('the place', () => {
  it('has rows of one width, and everything stands on a floor or against a wall', () => {
    for (const [area, map] of Object.entries(MAPS)) for (const row of map) expect(row.length, `${area}: ${row}`).toBe(map[0]!.length);
    for (const [item, area, c, r] of PICKUPS) expect(wayLength(area, startOf(area), at(c, r)), item).toBeGreaterThan(0);
  });

  it('has a real maze for a sewer', () => expect(wayLength('sewer', at(1, 1), at(17, 1))).toBeGreaterThan(30));

  it('keeps furniture out of each other', () => {
    const solid = THINGS.filter((thing) => thing[5] > 0);
    for (const [i, a] of solid.entries()) {
      for (const b of solid.slice(i + 1)) {
        if (a[1] === b[1]) expect(Math.hypot(a[2] - b[2], a[3] - b[3]), `${a[0]} ${b[0]}`).toBeGreaterThan(0.6);
      }
    }
  });
});

const startOf = (area: AreaId): Point => ({ prison: at(2, 2), roof: at(2, 1), sewer: at(1, 1), beach: at(13, 4) })[area];

describe('the guards', () => {
  it('get to every place on their round, and stay out of the walls', () => {
    const g = createGame();
    const visited = g.guards.map(() => new Set<number>());
    for (let t = 0; t < DAY - 1; t += DT) {
      stepGame(g, STILL, DT);
      for (const [i, one] of g.guards.entries()) {
        one.route.forEach((place, n) => Math.hypot(place.x - one.x, place.y - one.y) < 0.8 && visited[i]!.add(n));
        expect('#BXP').not.toContain(zoneAt(one.area, one.x, one.y));
      }
    }
    for (const [i, one] of g.guards.entries()) expect(visited[i]!.size, `guard ${i}`).toBe(one.route.length);
  });

  it('let you walk about by day, but not in their rooms, and not at night', () => {
    const g = createGame();
    Object.assign(g.me, at(20, 5));
    expect(trespassing(g)).toBe(false);
    Object.assign(g.me, at(19, 3));
    expect(trespassing(g)).toBe(true);
    Object.assign(g, { night: true, time: 60 });
    Object.assign(g.me, at(20, 5));
    expect(trespassing(g)).toBe(true);
    g.outfit = 'guard';
    expect(trespassing(g)).toBe(false);
    g.outfit = 'inspector';
    expect(trespassing(g)).toBe(true);
    g.night = false;
    expect(trespassing(g)).toBe(false);
  });

  it('chase, catch and bring you back with empty pockets, but what is dug stays dug', () => {
    const p = new Player();
    const officer = createGame().guards[0]!;
    Object.assign(officer, at(20, 6), { route: [at(20, 6)], turn: Math.PI });
    p.g.guards = [officer];
    Object.assign(p.g, { night: true, time: 60, checked: true, dug: 0.4 });
    p.g.items.set('spoon', 1);
    Object.assign(p.g.me, at(16, 6));
    p.wait(20);
    expect(p.log.some(({ kind }) => kind === 'spotted')).toBe(true);
    expect(p.log.filter(({ kind }) => kind === 'hurt')).toHaveLength(HEARTS);
    expect(p.log.some(({ kind }) => kind === 'caught')).toBe(true);
    expect(has(p.g, 'spoon')).toBe(false);
    expect(p.g.dug).toBe(0.4);
    expect(zoneAt('prison', p.g.me.x, p.g.me.y)).toBe('c');
    expect(p.g.night).toBe(false);
  });

  it('lose a fair fight against quick fists', () => {
    const p = new Player();
    const officer = createGame().guards[0]!;
    Object.assign(officer, at(8, 6), { route: [at(8, 6)], turn: Math.PI });
    p.g.guards = [officer];
    Object.assign(p.g, { night: true, time: 60, checked: true });
    Object.assign(p.g.me, at(5, 6));
    for (let i = 0; i < 600 && officer.mode !== 'out'; i++) {
      p.step({ turn: Math.atan2(officer.y - p.g.me.y, officer.x - p.g.me.x), punch: Math.hypot(officer.x - p.g.me.x, officer.y - p.g.me.y) < 1.8 });
    }
    expect(officer.mode).toBe('out');
    expect(p.g.me.hearts).toBeGreaterThan(0);
  });

  it('look for you when your bed is empty at night, and not when you are in your cell', () => {
    for (const away of [true, false]) {
      const p = new Player();
      p.g.guards = createGame().guards.slice(0, 1);
      Object.assign(p.g, { night: true });
      if (away) Object.assign(p.g.me, at(5, 20));
      p.wait(CHECK_AT + 40);
      expect(p.said('missing')).toBe(away);
      expect(p.said('checked')).toBe(!away);
    }
  });

  it('all leave the building for a fire alarm', () => {
    const p = new Player(true);
    Object.assign(p.g, { night: true, time: 20 });
    Object.assign(p.g.me, at(24, 5.3), { turn: -Math.PI / 2 });
    p.step({ tap: true, turn: -Math.PI / 2 });
    expect(p.g.alarm).toBeGreaterThan(0);
    Object.assign(p.g.me, at(2, 2));
    p.wait(35);
    const inside = p.g.guards.filter((one) => one.area === 'prison' && !one.boss && zoneAt('prison', one.x, one.y) !== 'y');
    expect(inside).toEqual([]);
  });
});

describe('what does not work', () => {
  const refuse = (setup: (g: Game) => void, spot: string, words: string): void => {
    const p = new Player();
    setup(p.g);
    p.use(spot);
    expect(p.said(words), words).toBe(true);
    expect(p.g.escaped).toBeNull();
    expect(p.g.dash).toBeNull();
  };
  it('a way out without what it needs only says something', () => {
    refuse(() => undefined, 'poster', 'poster');
    refuse(() => undefined, 'vent', 'ventDay');
    refuse((g) => void (g.night = true), 'vent', 'ventEmpty');
    refuse(() => undefined, 'alarm', 'alarmDay');
    refuse((g) => void g.items.set('drill', 1), 'crack', 'loud');
    refuse(() => undefined, 'fence', 'zap');
    refuse(() => undefined, 'car', 'car');
    refuse((g) => void (g.unscrewed = true), 'manhole', 'stink');
  });

  it('a parcel without stamps comes back, and a cart without socks gets searched', () => {
    const parcel = new Player();
    parcel.g.items.set('parcel', 1);
    parcel.use('post');
    parcel.wait(9);
    expect(parcel.said('returned')).toBe(true);
    expect(zoneAt('prison', parcel.g.me.x, parcel.g.me.y)).toBe('c');
    const cart = new Player();
    cart.use('cart');
    cart.wait(9);
    expect(cart.said('sniffed')).toBe(true);
    expect(cart.g.escaped).toBeNull();
  });

  it('a wrong answer at the front door costs the disguise', () => {
    const g = createGame();
    Object.assign(g, { quiz: 1, outfit: 'inspector' });
    answer(g, false);
    expect(g.outfit).toBe('stripes');
    expect(g.hunt).toBeGreaterThan(0);
    expect(g.quiz).toBeNull();
  });

  it('the coast guard is on the beach when the bell stops', () => {
    const g = createGame();
    Object.assign(g, { night: true, alarm: 0.01 });
    Object.assign(g.me, at(10, 4), { area: 'beach' });
    expect(stepGame(g, STILL, DT).some(({ kind }) => kind === 'caught')).toBe(true);
    expect(g.me.area).toBe('prison');
  });

  it('being caught never leaves half a disguise or half a dash behind', () => {
    const g = createGame();
    Object.assign(g, { outfit: 'guard', dash: { kind: 'drive', tactic: 'cop' }, hidden: 'cart', heli: 3 });
    caught(g);
    expect(g).toMatchObject({ outfit: 'stripes', dash: null, hidden: null, heli: null });
  });
});

describe('the index on the device', () => {
  const memory = (first?: string) => {
    const data = new Map(first === undefined ? [] : [[STORAGE_KEY, first]]);
    return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  };

  it('starts unknown, and remembers a tactic from its first step', () => {
    const storage = memory();
    const index = loadIndex(storage);
    expect(TACTIC_IDS.every((id) => index[id].steps.length === 0 && !index[id].escaped)).toBe(true);
    expect(findStep(index, 'dog', 1, storage)).toBe('tactic');
    expect(findStep(index, 'dog', 0, storage)).toBe('step');
    expect(findStep(index, 'dog', 0, storage)).toBeNull();
    expect(loadIndex(storage).dog).toEqual({ steps: [0, 1], escaped: false });
    findStep(index, 'dog', 2, storage);
    expect(loadIndex(storage).dog).toEqual({ steps: [0, 1, 2], escaped: true });
  });

  it('survives a value somebody has edited', () => {
    for (const bad of ['nonsense', '[]', '{"dog":5,"cop":{"steps":[9,"x",1],"escaped":"yes"}}']) {
      const index = loadIndex(memory(bad));
      expect(Object.keys(index)).toEqual([...TACTIC_IDS]);
      expect(index.cop.escaped).toBe(false);
      expect(index.cop.steps.every((step) => step < 4)).toBe(true);
    }
  });
});
