/**
 * Light Kane scene wiring checks — Boot always lands on KaneMenu.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = import.meta.dirname;

describe('KaneBootScene', () => {
  it('starts KaneMenu after create', () => {
    const source = readFileSync(resolve(dir, 'KaneBootScene.ts'), 'utf8');
    expect(source).toMatch(/super\('KaneBoot'\)/);
    expect(source).toMatch(/scene\.start\('KaneMenu'\)/);
  });
});

describe('KaneMenuScene overlays', () => {
  it('force-closes menu overlays on SHUTDOWN', () => {
    const source = readFileSync(resolve(dir, 'KaneMenuScene.ts'), 'utf8');
    expect(source).toMatch(/forceCloseAllMenuOverlays\(\)/);
    expect(source).toMatch(/Phaser\.Scenes\.Events\.SHUTDOWN/);
  });
});
