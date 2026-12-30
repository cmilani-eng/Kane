import { beforeEach, describe, expect, it } from 'vitest';
import { rememberMatchPrefs } from '../../database/matchPrefs';
import {
  resetMatchSummaries,
  writeMatchSummary,
} from '../../database/matchSummary';
import { mapCopy, resetLocaleForTests, setLocale, t } from '../../i18n';
import {
  fitLobbyTips,
  LOBBY_TIP_FONTS,
  type LobbyTipFont,
  lobbyDifficultyTipLine,
  lobbyFactionTipLine,
  lobbyMapTipLine,
  lobbyMatchLengthTipLine,
  lobbySetupLine,
  lobbyStatusLine,
} from './lobbyPanel';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage(),
    configurable: true,
  });
  resetLocaleForTests();
});

describe('lobby status copy', () => {
  it('translates the join line and keeps the code', () => {
    setLocale('es');
    const line = lobbyStatusLine('joining', 'KANE01');
    expect(line).toContain('KANE01');
    expect(line).toContain('Uniéndote');
    expect(line).not.toContain('Joining');
    expect(lobbyStatusLine('blocked', null)).toBe('El código es demasiado corto');
  });

  it('surfaces the selected skirmish map label · blurb tip', () => {
    rememberMatchPrefs('nobles', 'normal', 'ridge');
    setLocale('en-GB');
    const map = mapCopy('ridge');
    expect(lobbyMapTipLine()).toBe(
      t('lobby.mapTip', { label: map.label, blurb: map.blurb }),
    );
    expect(lobbyMapTipLine()).toBe('Ridge · Diagonal bases · shifted belt');
    expect(lobbyMapTipLine()).toMatch(/^Ridge \u00b7 /);
    expect(lobbyMapTipLine()).toContain(' \u00b7 ');
    setLocale('pt-BR');
    expect(lobbyMapTipLine()).toMatch(/^Cume \u00b7 /);
  });

  it('pairs species, map, and difficulty for lobby setup context', () => {
    rememberMatchPrefs('brutes', 'hard', 'gap');
    setLocale('en-GB');
    expect(lobbySetupLine()).toBe('The Brutes  ·  Gap  ·  Hard');
  });

  it('surfaces the selected faction motto as a blurb tip', () => {
    rememberMatchPrefs('weirdos', 'normal', 'crossing');
    setLocale('en-GB');
    const tip = lobbyFactionTipLine();
    expect(tip).toBe('The Weirdos · WE KNOW WHAT WE ARE DOING. PROBABLY.');
    expect(tip).toMatch(/^The Weirdos \u00b7 /);
    expect(tip).toContain(' \u00b7 ');
    setLocale('pt-BR');
    expect(lobbyFactionTipLine()).toMatch(/^Os Doidos \u00b7 /);
  });

  it('surfaces the selected difficulty label · blurb tip', () => {
    rememberMatchPrefs('nobles', 'easy', 'ridge');
    setLocale('en-GB');
    const tip = lobbyDifficultyTipLine();
    expect(tip).toBe('Easy · Newcomer cushion · slow AI eco');
    expect(tip).toMatch(/^Easy \u00b7 /);
    expect(tip).toContain(' \u00b7 ');
    setLocale('es');
    expect(lobbyDifficultyTipLine()).toMatch(/^Fácil \u00b7 /);
  });

  it('estimates match length from recent summaries, else a default tip', () => {
    setLocale('en-GB');
    resetMatchSummaries();
    expect(lobbyMatchLengthTipLine()).toContain('10');
    writeMatchSummary({
      id: 'm-a',
      version: 1,
      endedAtMs: 1,
      durationMs: 8 * 60_000,
      result: 'victory',
      won: true,
      species: 'brutes',
      difficulty: 'normal',
      playerUnitsLeft: 1,
      enemyUnitsLeft: 0,
      playerBuildingsLeft: 1,
      enemyBuildingsLeft: 0,
      sink: 'localStorage',
    });
    writeMatchSummary({
      id: 'm-b',
      version: 1,
      endedAtMs: 2,
      durationMs: 12 * 60_000,
      result: 'defeat',
      won: false,
      species: 'brutes',
      difficulty: 'normal',
      playerUnitsLeft: 0,
      enemyUnitsLeft: 1,
      playerBuildingsLeft: 0,
      enemyBuildingsLeft: 1,
      sink: 'localStorage',
    });
    expect(lobbyMatchLengthTipLine()).toContain('10');
  });
});


/** Fake text measure: wraps every `wrap` chars, line box = size + 3, plus spacing between rows. */
function fakeMeasure(wrap = 20) {
  return (text: string, font: LobbyTipFont): number => {
    if (!text) return 0;
    const rows = text
      .split('\n')
      .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / wrap)), 0);
    return rows * (font.size + 3) + (rows - 1) * font.lineSpacing;
  };
}

describe('lobby tip fit', () => {
  const big = LOBBY_TIP_FONTS[0];
  const small = LOBBY_TIP_FONTS[LOBBY_TIP_FONTS.length - 1];

  it('keeps every tip at the largest font when there is room', () => {
    const fit = fitLobbyTips(['a', 'b', 'c'], 200, fakeMeasure());
    expect(fit.lines).toEqual(['a', 'b', 'c']);
    expect(fit.font).toBe(big);
  });

  it('drops tips that would run past the room, in order', () => {
    const tips = Array.from({ length: 26 }, (_, i) => `tip ${i}`);
    const measure = fakeMeasure();
    const fit = fitLobbyTips(tips, 40, measure);
    expect(fit.lines).toEqual(['tip 0', 'tip 1']);
    expect(measure(fit.lines.join('\n'), fit.font)).toBeLessThanOrEqual(40);
  });

  it('skips a tip that wraps too tall but keeps a shorter one after it', () => {
    const long = 'x'.repeat(50);
    const fit = fitLobbyTips(['setup', long, 'short'], 40, fakeMeasure());
    expect(fit.lines).toEqual(['setup', 'short']);
  });

  it('steps down a font size when that fits more tips', () => {
    // Two rows: 12px needs 15 + 4 + 15 = 34, 11px needs 14 + 2 + 14 = 30.
    const fit = fitLobbyTips(['a', 'b', 'c'], 31, fakeMeasure());
    expect(fit.lines).toEqual(['a', 'b']);
    expect(fit.font).toBe(small);
  });

  it('shows nothing when there is no room', () => {
    expect(fitLobbyTips(['a'], 0, fakeMeasure()).lines).toEqual([]);
    expect(fitLobbyTips(['a'], 10, fakeMeasure()).lines).toEqual([]);
  });
});
