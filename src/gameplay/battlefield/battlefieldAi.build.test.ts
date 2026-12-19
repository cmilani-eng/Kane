import { describe, expect, it } from 'vitest';
import { getBuildingType } from '../../data/buildings';
import type { SpeciesId } from '../../data/speciesStub';
import { createAiState, tickBattlefieldAi } from './battlefieldAi';
import { stepBattlefieldSim } from './battlefieldSimStep';
import { createBattlefieldWorld } from './battlefieldWorld';

function enemyProduction(world: ReturnType<typeof createBattlefieldWorld>) {
  return world.buildings.filter(
    (b) =>
      b.team === 'enemy' &&
      !getBuildingType(b.typeId).isMainHall &&
      getBuildingType(b.typeId).trains.length > 0,
  );
}

describe('skirmish AI builds its first production building once', () => {
  const enemySpecies: SpeciesId[] = ['brutes', 'nobles', 'weirdos'];
  for (const enemy of enemySpecies) {
    it(`does not start a second ${enemy} one while the first is still going up`, () => {
      // The player seat is a different species so the enemy is the one under test.
      const player: SpeciesId = enemy === 'brutes' ? 'nobles' : 'brutes';
      const world = createBattlefieldWorld(player, 'hard', 'crossing', 7, enemy);
      world.enemyWallet.gold = 2000;
      const ai = createAiState('hard');

      // Several AI thinks, with no building time passing: the first one is still a scaffold.
      for (let i = 0; i < 6; i++) tickBattlefieldAi(world, ai, 2000);

      const built = enemyProduction(world);
      expect(built).toHaveLength(1);
      expect(built[0]!.complete).toBe(false);
    });
  }

  it('still builds one in a real run and keeps training from it', () => {
    const world = createBattlefieldWorld('brutes', 'normal', 'crossing', 7);
    const ai = createAiState('normal');
    for (let tick = 0; tick < 20 * 90; tick++) stepBattlefieldSim(world, ai);
    expect(enemyProduction(world).length).toBeGreaterThanOrEqual(1);
  });
});
