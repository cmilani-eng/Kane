/** The way from the mode menu to the first move, for every kind of game. */
import { describe, expect, it } from 'vitest';
import type { GamePanelSpec } from '../../presentation/ui/gamePanel';
import { ChessMenus, dealUpgrades, freshSetup, type GameSetup, type MenuHost } from './chessMenus';
import { KNIGHT } from './chessCore';
import { emptyProgress, upgradesInUse, type Progress } from './chessStore';
import { costOf } from './chessUpgrades';

/** A stand-in for the scene: remembers the open box and what the menus asked for. */
function table(initial: Partial<Progress> = {}) {
  let progress: Progress = { ...emptyProgress(), ...initial };
  let open: GamePanelSpec | null = null;
  const started: GameSetup[] = [];
  let seed = 7;
  const host: MenuHost = {
    progress: () => progress,
    remember: (change) => {
      progress = { ...progress, ...change };
    },
    open: (spec) => {
      open = spec;
    },
    start: (setup) => started.push(setup),
    sound: () => undefined,
    seed: () => seed++,
  };
  const press = (label: string): void => {
    // A piece tab may carry a mark (the one showing) and a count of its upgrades.
    const tab = (text: string): string => text.replace(/^▸ /, '').replace(/ \(\d+\)$/, '');
    const button = open?.buttons.find((b) => b.label === label || tab(b.label) === label);
    if (!button) throw new Error(`No key "${label}" among: ${open?.buttons.map((b) => b.label).join(', ')}`);
    button.onClick();
  };
  return { menus: new ChessMenus(host), press, started, panel: () => open!, progress: () => progress };
}

describe('starting a game', () => {
  it.each([
    ['CLASSIC', 'classic'],
    ['POWER-UP', 'powerup'],
    ['BLITZ', 'blitz'],
  ])('%s against the computer starts straight away', (key, mode) => {
    const game = table();
    game.menus.modes();
    game.press(key);
    game.press('MEDIUM');
    expect(game.started).toEqual([{ mode, vsComputer: true, level: 'medium', human: 0, upgrades: [[], []] }]);
    expect(game.progress().level).toBe('medium');
  });

  it('remembers the colour and the clock', () => {
    const game = table();
    game.menus.modes();
    game.press('BLITZ');
    game.press('Play as: White ›');
    game.press('Clock: 3 min + 2 s ›');
    game.press('HARD');
    expect(game.progress()).toMatchObject({ playAs: 'black', blitz: '5+0' });
    expect(game.started[0]).toMatchObject({ human: 1, level: 'hard' });
  });

  it('starts a two-player game without asking for a level', () => {
    const game = table();
    game.menus.modes();
    game.press('CLASSIC');
    game.press('2 PLAYERS');
    expect(game.started[0]).toMatchObject({ vsComputer: false });
  });
});

describe('Upgrades', () => {
  it('shows what both sides bring before a game against the computer', () => {
    const game = table({ owned: ['longLeap'] });
    game.menus.modes();
    game.press('UPGRADES');
    game.press('HARD');
    expect(game.started).toEqual([]);
    expect(game.panel().copy).toContain('You: Long Leap');
    expect(game.panel().copy).toContain('Computer · Hard:');
    game.press('START');
    const [white, black] = game.started[0]!.upgrades;
    expect(white).toEqual(['longLeap']);
    expect(costOf(black)).toBe(costOf(white) + 5);
  });

  it('buys in the Workshop, keeps it, and refunds it', () => {
    const game = table({ points: 10 });
    game.menus.modes();
    game.press('UPGRADES');
    game.press('WORKSHOP');
    game.press('Queen');
    game.press('Buy Amazon');
    expect(game.progress()).toMatchObject({ owned: ['amazon'], points: 2 });
    game.press('REFUND ALL');
    expect(game.progress()).toMatchObject({ owned: [], points: 10 });
    game.press('DONE');
    expect(game.panel().title).toBe('WHO PLAYS?');
  });

  it('gives two players equal budgets, ignoring saved upgrades and points', () => {
    const game = table({ owned: ['amazon'], points: 99 });
    game.menus.modes();
    game.press('UPGRADES');
    game.press('2 PLAYERS');
    expect(game.panel().pill).toBe('10 points to spend');
    game.press('Queen');
    game.press('Buy Amazon');
    expect(game.panel().pill).toBe('2 points to spend');
    game.press('NEXT PLAYER');
    expect(game.panel().pill).toBe('10 points to spend');
    game.press('Knight');
    game.press('Buy Trot');
    game.press('Buy Long Leap');
    game.press('START GAME');
    game.press('START');
    expect(game.started[0]!.upgrades).toEqual([['amazon'], ['trot', 'longLeap']]);
    expect(game.progress()).toMatchObject({ owned: ['amazon'], points: 99 });
  });

  it('lets a player take a pick back', () => {
    const game = table();
    game.menus.modes();
    game.press('UPGRADES');
    game.press('2 PLAYERS');
    game.press('Buy Spearhead');
    game.press('Spearhead · bought');
    expect(game.panel().pill).toBe('10 points to spend');
  });

  it('matches the computer again on "play again", after more has been bought', () => {
    const game = table({ owned: ['longLeap', 'tunnel'] });
    const before = dealUpgrades({ ...freshSetup(), mode: 'upgrades', level: 'medium' }, ['longLeap'], 1);
    game.menus.again(before);
    game.press('START');
    const [white, black] = game.started[0]!.upgrades;
    expect(white).toEqual(['longLeap', 'tunnel']);
    expect(costOf(black)).toBe(costOf(white));
  });

  it('puts the computer on the other side when the player is Black', () => {
    const setup = dealUpgrades({ ...freshSetup(), level: 'medium', human: 1 }, ['vault'], 3);
    expect(setup.upgrades[1]).toEqual(['vault']);
    expect(costOf(setup.upgrades[0])).toBe(3);
  });

  it('plays any other game again with the same settings', () => {
    const game = table();
    const setup: GameSetup = { ...freshSetup(), mode: 'blitz', vsComputer: false };
    game.menus.again(setup);
    expect(game.started).toEqual([setup]);
  });
});

describe('choosing which upgrades are used', () => {
  /** From the mode menu to the "ready" box of a game against the computer. */
  function ready(initial: Partial<Progress> = {}) {
    const game = table(initial);
    game.menus.modes();
    game.press('UPGRADES');
    game.press('MEDIUM');
    return game;
  }
  const keys = (game: ReturnType<typeof table>): string[] => game.panel().buttons.map((b) => b.label);

  it('switches a bought upgrade off, and the computer matches what is left', () => {
    const game = ready({ owned: ['longLeap', 'amazon'] });
    game.press('MY UPGRADES');
    game.press('Queen');
    game.press('Amazon · on');
    game.press('DONE');
    expect(game.panel().copy).toContain('You: Long Leap\n');
    game.press('START');
    const [white, black] = game.started[0]!.upgrades;
    expect(white).toEqual(['longLeap']);
    expect(costOf(black)).toBe(costOf(white));
    expect(game.started[0]!.handPicked).toBeFalsy();
    expect(game.progress()).toMatchObject({ owned: ['longLeap', 'amazon'], benched: ['amazon'] });
  });

  it('offers only bought upgrades for your side', () => {
    const game = ready({ owned: ['trot'] });
    game.press('MY UPGRADES');
    game.press('Rook');
    expect(game.panel().copy).toContain('Tunnel (not bought)');
    expect(keys(game).filter((key) => key.startsWith('Use '))).toEqual([]);
    game.press('Knight');
    expect(keys(game)).toContain('Trot · on');
    expect(keys(game)).not.toContain('Use Long Leap');
  });

  it('switches all of yours off, and on again', () => {
    const game = ready({ owned: ['trot', 'amazon'] });
    game.press('MY UPGRADES');
    game.press('ALL OFF');
    expect(upgradesInUse(game.progress())).toEqual([]);
    game.press('ALL ON');
    expect(upgradesInUse(game.progress())).toEqual(['trot', 'amazon']);
  });

  it('brings back the same computer set when yours are switched off and on again', () => {
    const game = ready({ owned: ['longLeap', 'vault', 'tunnel'] });
    const dealt = game.panel().copy;
    game.press('MY UPGRADES');
    game.press('ALL OFF');
    game.press('ALL ON');
    game.press('DONE');
    expect(game.panel().copy).toBe(dealt);
  });

  it('keeps one switched off for later games, while a new purchase starts on', () => {
    const game = ready({ owned: ['amazon'], benched: ['amazon'], points: 4 });
    expect(game.panel().copy).toContain('You: none');
    game.menus.workshop(KNIGHT, '');
    game.press('Buy Long Leap');
    expect(upgradesInUse(game.progress())).toEqual(['longLeap']);
  });

  it('lets you pick any upgrades for the computer, bought or not, and says no points are earned', () => {
    const game = ready();
    game.press('COMPUTER’S UPGRADES');
    game.press('NONE');
    game.press('Queen');
    game.press('Use Amazon');
    game.press('Rook');
    game.press('Use Tunnel');
    game.press('DONE');
    expect(game.panel().result).toContain('no points');
    game.press('START');
    expect(game.started[0]).toMatchObject({ upgrades: [[], ['tunnel', 'amazon']], handPicked: true });
  });

  it('takes one of the computer’s own choices away from it', () => {
    const game = ready({ owned: ['amazon'], foePicks: ['trot', 'vault'] });
    game.press('COMPUTER’S UPGRADES');
    game.press('Knight');
    game.press('Trot · on');
    expect(game.progress().foePicks).toEqual(['vault']);
  });

  it('leaves the computer choosing until you change something', () => {
    const game = ready({ owned: ['longLeap'] });
    const dealt = game.panel().copy;
    game.press('COMPUTER’S UPGRADES');
    game.press('DONE');
    expect(game.panel().copy).toBe(dealt);
    expect(game.panel().result).toBeFalsy();
    expect(game.progress().foePicks).toBeNull();
  });

  it('hands the choice back to the computer', () => {
    const game = ready({ owned: ['longLeap'] });
    const dealt = game.panel().copy;
    game.press('COMPUTER’S UPGRADES');
    game.press('NONE');
    game.press('LET IT CHOOSE');
    game.press('DONE');
    expect(game.progress().foePicks).toBeNull();
    expect(game.panel().copy).toBe(dealt);
    expect(game.panel().result).toBeFalsy();
  });

  it('keeps the computer’s hand-picked set for "play again"', () => {
    const game = table({ foePicks: ['amazon'] });
    game.menus.again({ ...freshSetup(), mode: 'upgrades', level: 'easy' });
    game.press('START');
    expect(game.started[0]).toMatchObject({ upgrades: [[], ['amazon']], handPicked: true });
  });

  it('gives the hand-picked set to White when you play Black', () => {
    const game = ready({ playAs: 'black', foePicks: ['trot'] });
    game.press('START');
    expect(game.started[0]!.upgrades).toEqual([['trot'], []]);
  });

  it('keeps two players to their own picks, with no keys about the computer', () => {
    const game = table({ foePicks: ['amazon'] });
    game.menus.modes();
    game.press('UPGRADES');
    game.press('2 PLAYERS');
    game.press('NEXT PLAYER');
    game.press('START GAME');
    expect(keys(game)).toEqual(['START', 'BACK']);
    game.press('START');
    expect(game.started[0]).toMatchObject({ upgrades: [[], []] });
    expect(game.started[0]!.handPicked).toBeFalsy();
  });

  it('does not carry a hand-picked game into another mode', () => {
    const game = ready({ foePicks: ['amazon'] });
    game.press('BACK');
    game.press('BACK');
    game.press('CLASSIC');
    game.press('EASY');
    expect(game.started[0]!.handPicked).toBeFalsy();
    expect(game.started[0]!.upgrades).toEqual([[], []]);
  });
});
