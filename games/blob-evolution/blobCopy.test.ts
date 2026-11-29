import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocaleForTests, setLocale } from '../../src/i18n';
import {
  blobChain,
  blobChaseBanner,
  blobChaseCaption,
  blobChaseEnd,
  blobChaseHud,
  blobEaten,
  blobHazardLose,
  blobHazardNote,
  blobHudLine,
  blobRpsTie,
  blobStageName,
} from './blobCopy';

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

describe('blob evolution copy', () => {
  it('translates stages, the chain, the HUD, and a tie', () => {
    setLocale('es');
    expect(blobStageName(5)).toBe('Ángel');
    expect(blobChain()).toContain('Arcoíris');
    expect(blobChain()).not.toContain('Rainbow');

    const hud = blobHudLine(1, 0.58, 3.05, 12);
    expect(hud.startsWith('BLOB EVOLUTION')).toBe(true);
    expect(hud).toContain('TAMAÑO');
    expect(hud).toContain('RIVALES: 12');
    expect(hud).not.toContain('SIZE');

    const tie = blobRpsTie('rock');
    expect(tie).toContain('Piedra');
    expect(tie).not.toContain('Both chose');

    expect(blobEaten().title).toContain('comieron');
  });

  it('names every deadly obstacle on the start panel and says what caught you, in each language', () => {
    const deadly = {
      'en-GB': ['black holes', 'tornadoes', 'red blobs'],
      'pt-BR': ['buracos negros', 'tornados', 'bolhas vermelhas'],
      es: ['agujeros negros', 'tornados', 'masas rojas'],
    } as const;
    for (const [locale, names] of Object.entries(deadly)) {
      setLocale(locale as keyof typeof deadly);
      for (const name of names) expect(blobHazardNote()).toContain(name);
      const endings = (['blackHole', 'tornado', 'redBlob'] as const).map((kind) => blobHazardLose(kind));
      expect(new Set(endings.map((e) => e.title)).size).toBe(3);
      expect(new Set(endings.map((e) => e.body)).size).toBe(3);
    }
    setLocale('en-GB');
    expect(blobHazardLose('blackHole').body).toContain('black hole');
    expect(blobHazardLose('tornado').body).toContain('tornado');
    expect(blobHazardLose('redBlob').body).toContain('red blob');
  });

  it('tells Speed Chase in each language: cutscene, warnings, counts and how it ended', () => {
    const seen: Record<string, string[]> = {};
    for (const locale of ['en-GB', 'pt-BR', 'es'] as const) {
      setLocale(locale);
      const captions = (['calm', 'omen', 'rules'] as const).map(blobChaseCaption);
      const banners = (['start', 'roar', 'hunt', 'hidden', 'rest'] as const).map(blobChaseBanner);
      expect(new Set([...captions, ...banners]).size).toBe(8);
      for (const line of [...captions, ...banners]) expect(line).not.toMatch(/^blob\.|[{}]/);
      const hud = blobChaseHud(7, 12, 4);
      expect(hud.split('\n')).toHaveLength(3);
      expect(hud).toMatch(/7.*12/);
      expect(hud).toContain('4');
      const lost = blobChaseEnd(false, 3, 12);
      expect(lost.body).toContain('#3');
      expect(lost.body).toContain('12');
      const won = blobChaseEnd(true, 1, 12);
      expect(won.title).not.toBe(lost.title);
      expect(won.pill).not.toBe(lost.pill);
      seen[locale] = [...captions, ...banners, won.title, lost.title];
    }
    expect(new Set(Object.values(seen).map((lines) => lines.join())).size).toBe(3);
  });
});
