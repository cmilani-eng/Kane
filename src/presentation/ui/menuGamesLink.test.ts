import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocaleForTests, setLocale } from '../../i18n';
import { MENU_GAMES_LINK_ID, menuGamesLinkCopy } from './menuGamesLink';
import { installMemoryStorage } from '../../test/memoryStorage';

beforeEach(() => {
  installMemoryStorage();
  resetLocaleForTests();
});

describe('menuGamesLink', () => {
  it('localizes the Games hub aria-label', () => {
    expect(menuGamesLinkCopy()).toEqual({
      text: '← Games',
      ariaLabel: 'Back to Games hub',
    });
    setLocale('es');
    expect(menuGamesLinkCopy().ariaLabel).toBe('Volver al selector de juegos');
    expect(menuGamesLinkCopy().text).toBe('← Juegos');
  });

  it('wires the menu DOM twin and KaneMenuScene show/hide', () => {
    const ui = resolve(import.meta.dirname, 'menuGamesLink.ts');
    const scene = resolve(import.meta.dirname, '../../games/kane/KaneMenuScene.ts');
    const mod = readFileSync(ui, 'utf8');
    const menu = readFileSync(scene, 'utf8');
    expect(mod).toContain(MENU_GAMES_LINK_ID);
    expect(mod).toContain("setAttribute('aria-label'");
    expect(mod).toContain('menu.gamesAria');
    expect(menu).toContain('showMenuGamesLink');
    expect(menu).toContain('hideMenuGamesLink');
  });
});