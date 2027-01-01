import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GamePanelSpec } from '../../presentation/ui/gamePanel';
import { AWAY_MS, FriendTable, readMessage, type TableHost } from './chessFriend';
import { emptyStock, parseSquare, type Action } from './chessCore';
import { createMatch, playAction, resign, type Match } from './chessMatch';
import { ChessMenus, type GameSetup } from './chessMenus';
import type { TableEvents } from '../../networking/friendTable';
import { legalActions } from './chessRules';
import { emptyProgress } from './chessStore';
import { maskOf } from './chessUpgrades';

const move = (text: string): Action => ({ type: 'move', from: parseSquare(text.slice(0, 2)), to: parseSquare(text.slice(2)) });

/** One browser: the real table and menus over a scene that only keeps the match. */
class Browser {
  events!: TableEvents;
  sent: string[] = [];
  other!: Browser;
  match: Match | null = null;
  setup!: GameSetup;
  box: GamePanelSpec | null = null;
  gone = false;
  readonly table: FriendTable;

  constructor(code: string | null) {
    let progress = emptyProgress();
    const scene: TableHost = {
      progress: () => progress,
      remember: (change) => (progress = { ...progress, ...change }),
      open: (spec) => (this.box = spec),
      sound: () => undefined,
      seed: () => 4,
      start: (setup) => {
        this.setup = setup;
        this.box = null;
        const [white, black] = setup.upgrades;
        this.match = createMatch({ mode: setup.mode, upgrades: [maskOf(white), maskOf(black)], powers: setup.powers, seed: setup.friend!.seed });
      },
      play: (action) => {
        const result = playAction(this.match!, action);
        if (result) this.match = result.match;
        return !!result;
      },
      end: (outcome) => {
        if (!this.match || this.match.outcome) return false;
        this.match = { ...this.match, outcome };
        this.table.showOver(outcome, () => undefined);
        return true;
      },
      clear: () => (this.match = null),
      refresh: () => this.match?.outcome && this.table.showOver(this.match.outcome, () => undefined),
      leaveTable: () => this.table.leave(),
    };
    this.table = new FriendTable(code, scene, new ChessMenus(scene), (_code, events) => {
      this.events = events;
      return {
        send: (text) => {
          this.sent.push(text);
          this.other.events.message(text);
        },
        leave: () => (this.gone = true),
      };
    });
  }

  press(label: string): void {
    const key = this.box?.buttons.find((button) => button.label.startsWith(label));
    if (!key) throw new Error(`no key ${label} in ${this.box?.copy}`);
    key.onClick();
  }

  play(action: Action): void {
    this.match = playAction(this.match!, action)!.match;
    this.table.tell({ action });
  }
}

let ann: Browser;
let ben: Browser;

beforeEach(() => {
  vi.useFakeTimers();
  ann = new Browser(null);
  ben = new Browser('ABC234');
  ann.other = ben;
  ben.other = ann;
  ann.events.seated('Ben', true);
  ben.events.seated('Ann', false);
});
afterEach(() => vi.useRealTimers());

describe('a game against a friend', () => {
  it('is the same game in both browsers, in the mode the host picks', () => {
    expect(ann.box?.copy).toContain('Ben');
    expect(ben.box?.buttons).toHaveLength(1); // only the host picks
    ann.press('POWER-UP');
    expect([ann.setup.human, ben.setup.human]).toEqual([0, 1]);
    expect(ben.setup).toMatchObject({ mode: 'powerup', vsComputer: false, friend: { name: 'Ann', seed: 4 } });
    const used = new Set<string>();
    for (let i = 0; i < 200 && !ann.match!.outcome; i++) {
      const { pos } = ann.match!;
      const all = legalActions(pos);
      const powers = all.filter((action) => action.type !== 'move');
      const from = powers.length > 0 ? powers : all;
      const action = from[(i * 31) % from.length]!;
      used.add(action.type);
      (pos.turn === ann.setup.human ? ann : ben).play(action);
      expect(ben.match).toEqual(ann.match);
    }
    expect(used.size).toBeGreaterThan(4);
  });

  it('starts an Upgrades game once both have picked, and changes colours for the next', () => {
    ann.press('UPGRADES');
    ann.press('START');
    expect(ann.match).toBeNull();
    expect(ann.box?.copy).toContain('Ben');
    ben.box!.buttons.find((button) => button.label.startsWith('Buy'))!.onClick();
    ben.press('START');
    expect(ben.setup.upgrades[0]).toEqual([]);
    expect(ben.setup.upgrades[1]).toHaveLength(1);
    expect(ann.setup.upgrades).toEqual(ben.setup.upgrades);
    expect(ann.match).toEqual(ben.match);

    const { outcome } = resign(ann.match!, 0);
    ann.match = { ...ann.match!, outcome };
    ann.table.tell({ over: outcome! });
    expect(ben.match!.outcome).toEqual({ winner: 1, reason: 'resign' });
    expect(ben.box?.buttons.some((button) => button.label === 'PLAY AGAIN')).toBe(false);
    ann.table.showOver(outcome!, () => undefined);
    ann.press('PLAY AGAIN');
    ann.press('CLASSIC');
    expect([ann.setup.human, ben.setup.human]).toEqual([1, 0]);
    ann.events.message(JSON.stringify({ g: 1, action: move('e2e4') })); // late, from the game before
    expect(ann.match!.turns).toBe(0);
  });

  it('is won by the one who stays', () => {
    ann.press('CLASSIC');
    ben.table.leave();
    expect(ann.match!.outcome).toEqual({ winner: 0, reason: 'left' });
    expect(ann.gone).toBe(true);
    expect(ann.box?.buttons.some((button) => button.label === 'PLAY AGAIN')).toBe(false);
  });

  it('waits for a lost connection, but not for ever', () => {
    ann.press('CLASSIC');
    ann.events.present(false);
    expect(ann.table.lost).toBe(true);
    vi.advanceTimersByTime(AWAY_MS - 1);
    ann.events.present(true);
    vi.advanceTimersByTime(AWAY_MS);
    expect(ann.match!.outcome).toBeNull();
    ann.events.present(false);
    vi.advanceTimersByTime(AWAY_MS);
    expect(ann.match!.outcome).toEqual({ winner: 0, reason: 'left' });
    expect(ben.match!.outcome).toEqual({ winner: 0, reason: 'left' }); // and is told when back
    expect(ben.gone).toBe(true);
  });

  it('ends when the friend sends a move the rules refuse', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    ann.press('CLASSIC');
    ben.events.message(JSON.stringify({ g: 1, action: move('e2e5') }));
    expect(ben.match!.outcome).toEqual({ winner: 1, reason: 'left' });
  });
});

it('reads only messages that make sense', () => {
  const game = { mode: 'blitz', seed: 1, hostColor: 0, blitz: '3+2' };
  const read = (value: unknown): unknown => readMessage(JSON.stringify(value));
  expect(read({ g: 1, new: game })).toEqual({ g: 1, new: game });
  expect(read({ g: 1, picks: { ids: [], powers: emptyStock() } })).not.toBeNull();
  for (const bad of [
    null,
    [],
    { new: game },
    { g: 1 },
    { g: 1, new: { ...game, mode: 'chaos' } },
    { g: 1, new: { ...game, blitz: '0+0' } },
    { g: 1, picks: { ids: ['nope'], powers: emptyStock() } },
    { g: 1, picks: { ids: [], powers: { ...emptyStock(), bomb: 9 } } }, // more than the budget buys
    { g: 1, picks: { ids: [], powers: {} } },
    { g: 1, action: 'e2e4' },
    { g: 1, over: { winner: 0, reason: 'checkmate' } }, // only the board can say that
  ]) {
    expect(read(bad)).toBeNull();
  }
  expect(readMessage('{')).toBeNull();
  expect(readMessage(undefined)).toBeNull();
});
