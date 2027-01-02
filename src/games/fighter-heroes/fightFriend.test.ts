import { beforeEach, describe, expect, it } from 'vitest';
import type { TableEvents } from '../../networking/friendTable';
import { AWAY, FriendFight, QUIET, readWord } from './fightFriend';
import { stepMatch, type FighterId, type Input, type Match } from './fightRules';

const TICK = 1 / 60;
const still: Input = { x: 0, z: 0, press: [] };

/** One browser: the real thing over a scene that only keeps the match, and a line that can be cut. */
class Browser {
  events!: TableEvents;
  other!: Browser;
  match: Match | null = null;
  home: FighterId | null = null;
  sent: string[] = [];
  heard: string[] = [];
  direct = true;
  cut = false;
  gone = false;
  input: Input = still;
  readonly net: FriendFight;

  constructor() {
    const scene = {
      changed: () => undefined,
      begin: (match: Match, home: FighterId) => {
        this.match = match;
        this.home = home;
      },
    };
    this.net = new FriendFight(null, scene, (_code, events) => {
      this.events = events;
      const send = (text: string): void => {
        this.sent.push(text);
        if (!this.cut) this.other.events.message(text);
      };
      return { send, stream: send, isDirect: () => this.direct, leave: () => (this.gone = true) };
    });
  }

  /** A frame, as the scene plays it. */
  frame(): void {
    const { net, match, input } = this;
    net.tick(TICK, match && !net.host ? input : undefined);
    if (!net.host) this.heard.push(...net.news().map((event) => event.kind));
    else if (match && !net.stopped) for (const event of stepMatch(match, [input, net.theirs()], TICK)) net.saw(event);
    this.input = { ...input, press: [], pick: undefined };
  }
}

let ann: Browser;
let ben: Browser;
const play = (seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    ann.frame();
    ben.frame();
  }
};
/** Ann hosts. Both are ready, and the round has begun. */
const fight = (one: FighterId, two: FighterId): void => {
  ben.net.setReady(two);
  play(0.1);
  ann.net.setReady(one, 'water');
  play(2);
};

beforeEach(() => {
  ann = new Browser();
  ben = new Browser();
  ann.other = ben;
  ben.other = ann;
  ann.events.seated('Ben', true);
  ben.events.seated('Ann', false);
});

describe('a fight against a friend', () => {
  it('starts on both sides once both are ready, where the host says', () => {
    ann.net.setReady('fire', 'water');
    play(1.1);
    expect(ben.net.friendReady).toBe(true);
    expect(ann.match ?? ben.match).toBeNull();
    ben.net.setReady('giant');
    play(0.2);
    for (const side of [ann, ben]) {
      expect(side.match!.fighters.map(({ id }) => id)).toEqual(['fire', 'giant']);
      expect(side.home).toBe('water');
      expect(side.net.ready || side.net.friendReady).toBe(false);
    }
  });

  it('moves the guest by the guest’s controls, and looks the same to both', () => {
    fight('fire', 'water');
    ben.input = { x: -1, z: 0, press: [] };
    play(1);
    ben.input = still;
    play(0.5);
    const [a, b] = ann.match!.fighters;
    expect(b.x - a.x).toBeLessThan(2);
    for (const key of ['x', 'z', 'hp', 'energy'] as const) expect(ben.match!.fighters[1][key]).toBeCloseTo(b[key], 1);

    ben.input = { ...still, press: ['kick'] };
    play(1);
    expect(a.hp).toBeLessThan(100);
    expect(ben.match!.fighters[0].hp).toBeCloseTo(a.hp, 2);
    expect(ben.heard).toEqual(expect.arrayContaining(['fight', 'swing', 'hit']));
  });

  it('walks smoothly on the guest’s screen, even with few messages', () => {
    ann.direct = ben.direct = false;
    fight('fire', 'water');
    ann.input = { x: -1, z: 0, press: [] };
    play(0.4);
    const steps = Array.from({ length: 30 }, () => {
      const from = ben.match!.fighters[0].x;
      play(TICK);
      return from - ben.match!.fighters[0].x;
    });
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.5);
    ann.input = still;
    play(1);
    expect(ben.match!.fighters[0].x).toBeCloseTo(ann.match!.fighters[0].x, 2);
  });

  it('waits while the guest says which special, and uses that one', () => {
    fight('fire', 'copycat');
    ann.match!.fighters[1].energy = 100;
    ben.input = { ...still, press: ['special'] };
    play(0.1);
    expect([ann.net.stopped, ann.net.asksMe, ben.net.asksMe]).toEqual([true, false, true]);
    const at = ann.match!.t;
    play(1);
    expect(ann.match!.t).toBe(at);
    ben.net.answer('kungfu');
    expect(ben.net.asksMe).toBe(false);
    play(0.1);
    expect(ann.match!.fighters[1]).toMatchObject({ state: 'special', uses: 'kungfu' });
    expect(ben.match!.fighters[1]).toMatchObject({ state: 'special', uses: 'kungfu' });
    expect(ann.net.ask ?? ben.net.ask).toBeNull();
  });

  it('goes on with the energy still there when the guest wants no special after all', () => {
    fight('fire', 'copycat');
    ann.match!.fighters[1].energy = 100;
    ben.input = { ...still, press: ['special'] };
    play(0.1);
    ben.net.answer(null);
    play(0.2);
    expect(ann.net.stopped).toBe(false);
    expect(ann.match!.fighters[1]).toMatchObject({ state: 'stand', energy: 100 });
  });

  it('shows the mouse trap of one, and the other one in it, to both', () => {
    fight('kungfu', 'mouse');
    const [a, b] = ann.match!.fighters;
    a.x = b.x - 1.4;
    b.energy = 100;
    ben.input = { ...still, press: ['special'] };
    play(0.6);
    expect(ben.match!.blasts).toMatchObject([{ kind: 'mouse', owner: 1, hits: 0 }]);
    play(1);
    for (const { match } of [ann, ben]) {
      expect(match!.fighters[0].state).toBe('trapped');
      expect(match!.blasts).toMatchObject([{ kind: 'mouse', hits: 1 }]);
    }
  });

  it('waits for a friend who has gone quiet, and ends when they stay away', () => {
    fight('fire', 'water');
    ben.cut = true;
    play(QUIET + 0.1);
    expect(ann.net.waiting).toBe(true);
    const at = ann.match!.t;
    play(1);
    expect(ann.match!.t).toBe(at);
    ben.cut = false;
    play(0.1);
    expect(ann.net.waiting).toBe(false);

    ann.events.present(false);
    play(AWAY - 1);
    expect(ann.net.state).toBe('here');
    play(1.1);
    expect([ann.net.state, ann.gone]).toEqual(['gone', true]);
  });

  it('tells the friend when a player leaves', () => {
    fight('fire', 'water');
    ben.net.leave();
    expect([ann.net.state, ann.gone, ben.gone]).toEqual(['gone', true, true]);
  });

  it('starts another only when both want it, whatever was said before the last one', () => {
    fight('fire', 'water');
    const late = ben.sent.find((text) => text.includes('"ok":true'))!;
    ann.match!.wins[0] = 1;
    ann.match!.fighters[1].hp = 0;
    play(3.5);
    expect([ann.match!.phase, ben.match!.phase, ben.match!.winner]).toEqual(['done', 'done', 0]);
    ann.events.message(late.replace(/"n":\d+/, '"n":99999'));
    ann.net.setReady('fire');
    play(0.1);
    expect(ann.net.ready).toBe(true);
    const last = ben.match;
    ben.net.setReady('earth');
    // That made-up message was numbered far ahead.
    ben.sent = [];
    (ann.net as unknown as { seen: number }).seen = -1;
    play(1.2);
    expect(ben.match).not.toBe(last);
    expect(ben.match!.fighters[1].id).toBe('earth');
  });
});

describe('what the friend’s browser sends', () => {
  it('is read only if it makes sense', () => {
    fight('copycat', 'dragon');
    ann.match!.fighters[0].energy = 100;
    ann.input = { ...still, press: ['special'], pick: 'fire' };
    play(0.5);
    const shot = JSON.parse(ann.sent.at(-1)!) as Record<string, unknown>;
    expect(readWord(JSON.stringify(shot))).toEqual(shot);
    expect((shot.shot as { b: unknown[] }).b).toHaveLength(1);
    const spoil = (change: object): unknown => readWord(JSON.stringify({ ...shot, shot: { ...(shot.shot as object), ...change } }));
    for (const change of [{ ids: ['fire', 'toString'] }, { home: 'moon' }, { f: [] }, { b: [['kungfu', 0, 1, 1, 1, 1, 1, 1]] }, { e: [{ kind: 'constructor' }] }, { t: null }, { ask: 2 }]) {
      expect(spoil(change)).toBeNull();
    }
    const go = { n: 1, g: 1, id: 'fire', ok: false, go: [0, 1, 'kick'] };
    expect(readWord(JSON.stringify(go))).toMatchObject(go);
    for (const bad of ['', 'null', '[]', '{}', { ...go, go: [0, null] }, { ...go, go: [0, 1, 'fly'] }, { ...go, pick: 'copycat' }, { ...go, id: 'king' }, { ...go, n: -1 }]) {
      expect(readWord(typeof bad === 'string' ? bad : JSON.stringify(bad))).toBeNull();
    }
    expect(readWord('{"bye":true}')).toBe('bye');
  });
});
