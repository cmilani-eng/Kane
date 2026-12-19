import { describe, expect, it } from 'vitest';
import { createAiState } from './battlefieldAi';
import { tickFog } from './battlefieldFog';
import { issueAttackMoveSelected, stopSelected } from './battlefieldOrders';
import { stepBattlefieldSim } from './battlefieldSimStep';
import {
  createBattlefieldWorld,
  issueMoveSelected,
  spawnUnit,
  type BattlefieldWorld,
} from './battlefieldWorld';

/** One player bonker, an empty field, and optionally one weak enemy bonker in the way. */
function field(withBlocker: boolean): { world: BattlefieldWorld; bonker: ReturnType<typeof spawnUnit> } {
  const world = createBattlefieldWorld('brutes', 'practice', 'crossing', 7);
  world.units = [];
  const bonker = spawnUnit(world, { team: 'player', typeId: 'bonker', x: 600, y: 700, color: 1 });
  if (withBlocker) {
    const foe = spawnUnit(world, { team: 'enemy', typeId: 'bonker', x: 800, y: 700, color: 2 });
    foe.hp = 5;
  }
  bonker.selected = true;
  tickFog(world, world.fog);
  return { world, bonker };
}

function run(world: BattlefieldWorld, seconds: number): void {
  const ai = createAiState('practice');
  for (let i = 0; i < seconds * 20; i++) stepBattlefieldSim(world, ai);
}

describe('attack-move', () => {
  it('goes on to the clicked point after the fight on the way is won', () => {
    const { world, bonker } = field(true);
    issueAttackMoveSelected(world, 1400, 700);

    run(world, 90);

    expect(world.units.some((u) => u.team === 'enemy')).toBe(false);
    expect(bonker.x).toBeGreaterThan(1300);
    // Arrived: the order is finished, nothing keeps pulling the unit afterwards.
    expect(bonker.attackMove).toBe(false);
    expect(bonker.moveTarget).toBeNull();
  });

  it('still walks the whole way when nobody is in the way', () => {
    const { world, bonker } = field(false);
    issueAttackMoveSelected(world, 1400, 700);
    run(world, 90);
    expect(bonker.x).toBeGreaterThan(1300);
  });

  it('is cancelled by Stop, so the unit does not wander off again', () => {
    const { world, bonker } = field(true);
    issueAttackMoveSelected(world, 1400, 700);
    run(world, 2);
    stopSelected(world);
    const stoppedAt = bonker.x;

    run(world, 30);

    expect(bonker.x).toBeLessThan(stoppedAt + 400);
    expect(bonker.x).toBeLessThan(1300);
  });

  it('is replaced by a later plain move order', () => {
    const { world, bonker } = field(true);
    issueAttackMoveSelected(world, 1400, 700);
    run(world, 1);
    issueMoveSelected(world, 600, 1100);

    run(world, 60);

    expect(bonker.y).toBeGreaterThan(1000);
    expect(bonker.x).toBeLessThan(900);
  });
});
