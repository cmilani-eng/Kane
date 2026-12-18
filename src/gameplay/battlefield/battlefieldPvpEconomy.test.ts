import { describe, expect, it } from 'vitest';
import { tickBattlefieldEconomy } from './battlefieldEconomy';
import { createBattlefieldWorld } from './battlefieldWorld';

/** Hands an enemy-team gatherer a full load standing on its own stockpile. */
function depositFor(world: ReturnType<typeof createBattlefieldWorld>, team: 'player' | 'enemy'): number {
  const wallet = team === 'player' ? world.wallet : world.enemyWallet;
  const before = wallet.gold;
  const pile = world.stockpiles.find((s) => s.team === team)!;
  const worker = world.units.find((u) => u.team === team && u.canGather)!;
  worker.x = pile.x;
  worker.y = pile.y;
  worker.carrying = 8;
  worker.carryingResource = 'gold';
  tickBattlefieldEconomy(world);
  return wallet.gold - before;
}

describe('a two-player match is fair to both seats', () => {
  for (const difficulty of ['practice', 'easy', 'normal', 'hard'] as const) {
    it(`starts both seats with the same stock on ${difficulty}`, () => {
      const world = createBattlefieldWorld('brutes', difficulty, 'crossing', 7, 'nobles', true);
      expect(world.pvp).toBe(true);
      expect(world.enemyWallet).toEqual(world.wallet);
    });

    it(`pays both seats the same for a full load on ${difficulty}`, () => {
      const world = createBattlefieldWorld('brutes', difficulty, 'crossing', 7, 'nobles', true);
      expect(depositFor(world, 'enemy')).toBe(depositFor(world, 'player'));
    });
  }

  it('still gives the skirmish AI its difficulty handicap in single player', () => {
    const world = createBattlefieldWorld('brutes', 'easy', 'crossing', 7);
    expect(world.pvp).toBe(false);
    expect(world.enemyWallet.gold).toBeLessThan(world.wallet.gold);
    expect(depositFor(world, 'enemy')).toBeLessThan(depositFor(world, 'player'));
  });
});
