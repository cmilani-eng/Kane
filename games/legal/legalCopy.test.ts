import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocaleForTests, setLocale } from '../../src/i18n';
import { legalChrome, privacyCopy, termsCopy } from './legalCopy';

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

describe('legal page copy', () => {
  it('translates the privacy and terms pages', () => {
    setLocale('es');
    const chrome = legalChrome();
    expect(chrome.games).toBe('← Juegos');
    expect(chrome.play).toBe('Jugar KANE');
    expect(chrome.privacy).toBe('Privacidad');

    const privacy = privacyCopy();
    expect(privacy.title).toContain('Privacidad');
    expect(privacy.note).toContain('adsEnabled=false');
    expect(privacy.body).toContain('localStorage');
    expect(privacy.body).not.toContain('this device');
    expect(privacy.points.join(' ')).toContain('Cassio');
    expect(privacy.points.join(' ')).not.toContain('No sale of personal data');
    expect(privacy.points.join(' ')).toContain('OpenRouter');
    expect(privacy.points.join(' ')).toContain('Ask Owl');

    const terms = termsCopy();
    expect(terms.title).toContain('Términos');
    expect(terms.note).toContain('13+');
    expect(terms.points.join(' ')).toContain('aspecto');
    expect(terms.points.join(' ')).not.toContain('pay-to-win');
  });

  it('tells parents about the AI helpers in every language, naming only the provider actually used', () => {
    for (const locale of ['en-GB', 'pt-BR', 'es'] as const) {
      setLocale(locale);
      const points = privacyCopy().points;
      expect(points).toHaveLength(7);
      const ai = points.slice(3, 5).join(' ');
      expect(ai).toContain('OpenRouter');
      expect(ai).toContain('Ask Owl');
      expect(ai).not.toMatch(/ollama/i);
      for (const point of points) expect(point.trim().length).toBeGreaterThan(20);
    }
  });

  it('tells parents that posted movies are public, in every language', () => {
    for (const [locale, board] of [['en-GB', 'Others’ movies'], ['pt-BR', 'Filmes dos outros'], ['es', 'Películas de otros']] as const) {
      setLocale(locale);
      expect(privacyCopy().points[5]).toContain(`Movie Animator (${board})`);
    }
  });

  it('has a list item in privacy.html for every point, or legal.ts would leave the extra ones out', () => {
    const page = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
    expect(page.match(/<li>/g)).toHaveLength(privacyCopy().points.length);
  });
});
