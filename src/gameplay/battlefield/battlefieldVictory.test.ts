import { describe, expect, it } from 'vitest';
import { createBattlefieldWorld } from './battlefieldWorld';
import { evaluateMatch, matchEndReason } from './battlefieldVictory';

describe('evaluateMatch', () => {
  it('stays ongoing at the start of a skirmish', () => {
    const world = createBattlefieldWorld('brutes', 'easy', undefined, 1);
    expect(evaluateMatch(world)).toBe('ongoing');
  });

  it('ends in victory when the enemy keep falls', () => {
    const world = createBattlefieldWorld('brutes', 'easy', undefined, 1);
    for (const b of world.buildings) {
      if (b.team === 'enemy') b.hp = 0;
    }
    expect(evaluateMatch(world)).toBe('victory');
    expect(matchEndReason(world, 'victory')).toBe('keep');
  });

  it('ends in defeat when the player keep falls', () => {
    const world = createBattlefieldWorld('brutes', 'easy', undefined, 1);
    for (const b of world.buildings) {
      if (b.team === 'player') b.hp = 0;
    }
    expect(evaluateMatch(world)).toBe('defeat');
    expect(matchEndReason(world, 'defeat')).toBe('keep');
  });

  it('does not wipe when a side has only a keep and no barracks', () => {
    const world = createBattlefieldWorld('brutes', 'easy', undefined, 1);
    for (const u of world.units) {
      if (u.team === 'enemy') u.hp = 0;
    }
    for (const b of world.buildings) {
      if (b.team === 'enemy' && !b.typeId.includes('keep') && b.typeId !== 'junkyard' && b.typeId !== 'weird_core') {
        b.hp = 0;
      }
    }
    // Keep still up → match continues (workers can rebuild).
    expect(evaluateMatch(world)).toBe('ongoing');
  });

  it('reports core_hold when the hold timer is met', () => {
    const world = createBattlefieldWorld('brutes', 'easy', undefined, 1);
    world.playerCoreHoldMs = 999_999_999;
    expect(evaluateMatch(world)).toBe('victory');
    expect(matchEndReason(world, 'victory')).toBe('core_hold');
  });
});
