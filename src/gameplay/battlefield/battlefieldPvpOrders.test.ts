import { describe, expect, it } from 'vitest';
import { tickBattlefieldCombat } from './battlefieldCombat';
import { createBattlefieldWorld, type BattlefieldUnit } from './battlefieldWorld';

/** One unit of `team` with a foe standing next to it, after `order` and one combat tick. */
function targetAfter(team: 'player' | 'enemy', pvp: boolean, order: (u: BattlefieldUnit) => void): number | null {
  const world = createBattlefieldWorld('brutes', 'normal', 'crossing', 7, 'nobles', pvp);
  const unit = world.units.find((u) => u.team === team && u.canGather)!;
  const foe = world.units.find((u) => u.team !== team && u.team !== 'neutral')!;
  foe.x = unit.x + 60;
  foe.y = unit.y;
  order(unit);
  tickBattlefieldCombat(world, 50);
  return unit.attackTargetId;
}

const retreat = (u: BattlefieldUnit): void => {
  u.moveTarget = { x: u.x - 300, y: u.y };
};
const gather = (u: BattlefieldUnit): void => {
  u.gatherNodeId = 1;
};

describe('orders are obeyed in both seats of a two-player match', () => {
  for (const team of ['player', 'enemy'] as const) {
    it(`${team}: a retreating or gathering unit does not turn to fight`, () => {
      expect(targetAfter(team, true, retreat)).toBeNull();
      expect(targetAfter(team, true, gather)).toBeNull();
    });
  }

  it('still lets the computer fight back at any time in single player', () => {
    expect(targetAfter('enemy', false, retreat)).not.toBeNull();
  });
});
