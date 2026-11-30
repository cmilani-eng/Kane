/**
 * Lazy-load registration: scenes are added once, and skipped on a second call.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GAME_REGISTRY } from './registry';
import { ensureScenes, hasScene } from './registerScenes';

function fakeGame(existing: string[] = []) {
  const scenes = new Map<string, { key: string }>(existing.map((key) => [key, { key }]));
  return {
    scene: {
      getScene: (key: string) => scenes.get(key) ?? null,
      add: vi.fn((key: string, _Scene: unknown, _autoStart: boolean) => {
        scenes.set(key, { key });
      }),
    },
  } as unknown as Phaser.Game;
}

class DummyScene {
  // Phaser scene stand-in for registration tests.
}

describe('ensureScenes', () => {
  it('registers each missing scene key once', () => {
    const game = fakeGame();
    ensureScenes(game, [
      ['SkateRush', DummyScene as never],
      ['ChessMasters', DummyScene as never],
    ]);
    expect(game.scene.add).toHaveBeenCalledTimes(2);
    expect(hasScene(game, 'SkateRush')).toBe(true);
    expect(hasScene(game, 'ChessMasters')).toBe(true);
  });

  it('skips keys that are already registered', () => {
    const game = fakeGame(['SkateRush']);
    ensureScenes(game, [
      ['SkateRush', DummyScene as never],
      ['ChessMasters', DummyScene as never],
    ]);
    expect(game.scene.add).toHaveBeenCalledTimes(1);
    expect(game.scene.add).toHaveBeenCalledWith('ChessMasters', DummyScene, false);
  });
});

describe('lazy game modules', () => {
  it('every game index exports registerScenes (source check — no Phaser boot)', () => {
    for (const game of GAME_REGISTRY) {
      const indexPath = resolve(import.meta.dirname, game.id, 'index.ts');
      const source = readFileSync(indexPath, 'utf8');
      expect(source, game.id).toMatch(/export function registerScenes\(/);
    }
  });
});

describe('main boots only the picker', () => {
  it('does not statically import game scene modules', () => {
    const main = readFileSync(resolve(import.meta.dirname, '../main.ts'), 'utf8');
    expect(main).not.toMatch(/KaneBootScene|BlobEvolutionScene|SkateRushScene|ChessMastersScene/);
    expect(main).toMatch(/GamePickerScene/);
    expect(main).toMatch(/scene:\s*\[GamePickerScene\]/);
  });
});
