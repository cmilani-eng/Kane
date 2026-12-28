/**
 * Lazy-load registration: scenes are added once, and skipped on a second call.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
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
  // ensureScenes also gives each scene the key-capture fix, so a game must not add its own.
  it('every game index exports registerScenes and adds its scenes with ensureScenes (source check — no Phaser boot)', () => {
    for (const game of GAME_REGISTRY) {
      const indexPath = resolve(import.meta.dirname, game.id, 'index.ts');
      const source = readFileSync(indexPath, 'utf8');
      expect(source, game.id).toMatch(/export function registerScenes\(/);
      expect(source, game.id).toMatch(/ensureScenes\(game, \[/);
    }
  });
});

/** Scoreboard hooks live in scene/controller sources — keep them wired for every registry game. */
describe('scoreboard reporting', () => {
  function gameSources(gameId: string): string {
    const root = resolve(import.meta.dirname, gameId);
    const parts: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = resolve(dir, name);
        if (statSync(path).isDirectory()) {
          if (name === 'node_modules' || name === 'dist') continue;
          walk(path);
          continue;
        }
        if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
        parts.push(readFileSync(path, 'utf8'));
      }
    };
    walk(root);
    return parts.join('\n');
  }

  it('every game calls reportPlay with its registry id', () => {
    for (const game of GAME_REGISTRY) {
      const source = gameSources(game.id);
      expect(source, game.id).toContain(`reportPlay('${game.id}')`);
    }
  });

  it('Skate Rush posts a finished run score, and Blob Evolution posts wins/losses', () => {
    expect(gameSources('skate-rush')).toContain("reportScore('skate-rush'");
    expect(gameSources('blob-evolution')).toContain("reportResult('blob-evolution'");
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
