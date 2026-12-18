/**
 * Light wiring checks for KaneBattlefieldScene. The scene needs a running Phaser game, so
 * these read the source, like kaneBoot.test.ts. They guard bugs that only show on the
 * second match played on the same scene object (Phaser re-uses it on every restart).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(import.meta.dirname, 'KaneBattlefieldScene.ts'), 'utf8');

/** The text of the first method whose signature starts with `signature`, up to the next method. */
function methodBody(signature: string, until: string): string {
  const start = source.indexOf(signature);
  const end = source.indexOf(until, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe('KaneBattlefieldScene restart', () => {
  const create = methodBody('  create(data?', '  private splitHudCamera');

  it('starts every match on tick 0 with an empty order schedule', () => {
    expect(create).toMatch(/this\.simTick = 0;/);
    expect(create).toMatch(/this\.simAccMs = 0;/);
    expect(create).toMatch(/this\.schedule = createCommandSchedule\(\);/);
  });

  it('does not carry the last two-player connection or its state into the next match', () => {
    for (const field of ['lockstep', 'stopTransport', 'stopPeerWatch', 'presence', 'waitText']) {
      expect(create).toMatch(new RegExp(`this\\.${field} = null;`));
    }
    for (const field of ['outOfSync', 'peerSeen', 'peerLeft', 'waitingNow', 'wasStalling']) {
      expect(create).toMatch(new RegExp(`this\\.${field} = false;`));
    }
    expect(create).toMatch(/this\.stallCount = 0;/);
  });

  it('forgets the last match selection and last-seen enemy buildings', () => {
    expect(create).toMatch(/this\.selectedNode = null;/);
    expect(create).toMatch(/this\.selectedBuilding = null;/);
    expect(create).toMatch(/this\.enemyBuildingLastSeen\.clear\(\);/);
  });

  it('ignores a transport that finishes opening after the scene restarted', () => {
    const lockstep = methodBody('  private startLockstep(', '  /** Two-player: the friend');
    expect(create).toMatch(/this\.runId \+= 1;/);
    expect(lockstep).toMatch(/const run = this\.runId;/);
    expect(lockstep).toMatch(/run !== this\.runId/);
  });
});

describe('KaneBattlefieldScene two-player orders', () => {
  it('sends the selection-panel stance buttons through the shared tick like the F / R / M keys', () => {
    // The only direct stance toggles live in the single-player branch of toggleStance.
    const direct = source.match(/toggle(Formation|Rage|Mutation)Selected\(this\.world\)/g) ?? [];
    expect(direct).toHaveLength(3);
    const toggleStance = methodBody('  private toggleStance(', '  private issuePointerOrder');
    for (const call of direct) expect(toggleStance).toContain(call);
  });

  it('checks the stance button against the seat the viewer plays', () => {
    expect(source).not.toMatch(/this\.world\.speciesId !== '(nobles|brutes|weirdos)'/);
  });

  it('names the viewer species, not the host species, on the help, pause and end screens', () => {
    // Only the sim-facing spots (world creation, helper itself) may read world.speciesId.
    const reads = source.match(/this\.world\.speciesId/g) ?? [];
    expect(reads).toHaveLength(1); // viewerSpecies() itself
  });

  it('shows the guest their own kills and losses on the end card', () => {
    expect(source).toMatch(/playerUnitKills: this\.me === 'player' \? this\.world\.playerUnitKills : this\.world\.playerUnitLosses/);
    expect(source).toMatch(/playerUnitLosses: this\.me === 'player' \? this\.world\.playerUnitLosses : this\.world\.playerUnitKills/);
  });

  it('puts the shared canvas cursor back when the battle closes while A-click is armed', () => {
    const shutdown = source.match(
      /events\.once\(Phaser\.Scenes\.Events\.SHUTDOWN, \(\) => \{\s*this\.clearGameplayBlur\(\);[\s\S]*?\}\);/,
    );
    expect(shutdown?.[0]).toContain('setAttackMoveCursor(this.game.canvas, false)');
  });

  it('records a quit from the HUD menu button like the pause-menu quit', () => {
    expect(source).toMatch(/menuBtn\.on\('pointerup', \(\) => this\.quitToPicker\(\)\)/);
  });
});
