/**
 * In a two-player match the guest plays the enemy seat (`world.controlTeam === 'enemy'`).
 * Every selection helper the battle scene calls must follow that seat, not assume
 * the host's `player` team.
 */
import { describe, expect, it } from 'vitest';
import { getBuildingType } from '../../data/buildings';
import { heroForSpecies } from '../../data/heroes';
import {
  assignControlGroup,
  createControlGroups,
  recallControlGroup,
} from './battlefieldOrders';
import { tickFog } from './battlefieldFog';
import { heroHudState, recruitHero } from './battlefieldHeroes';
import { groupCenter } from './battlefieldGroupFocus';
import { stepSubgroup } from './battlefieldSubgroups';
import { findPlayerBasePoint } from './playerBase';
import {
  clearSelection,
  createBattlefieldWorld,
  selectAllVisibleSameType,
  type BattlefieldWorld,
} from './battlefieldWorld';

function guestWorld(): BattlefieldWorld {
  const world = createBattlefieldWorld('brutes', 'normal', 'crossing', 7, 'nobles', true);
  world.controlTeam = 'enemy';
  tickFog(world, world.fog);
  return world;
}

const selectedTeams = (world: BattlefieldWorld): string[] => [
  ...new Set(world.units.filter((u) => u.selected).map((u) => u.team)),
];

describe('the guest seat', () => {
  it('recalls a control group of its own units', () => {
    const world = guestWorld();
    const groups = createControlGroups();
    for (const u of world.units) u.selected = u.team === 'enemy';
    expect(assignControlGroup(world, groups, 1)).toBe(true);
    clearSelection(world);

    const n = recallControlGroup(world, groups, 1);

    expect(n).toBeGreaterThan(0);
    expect(selectedTeams(world)).toEqual(['enemy']);
  });

  it('double-click selects every visible unit of that type on its own team', () => {
    const world = guestWorld();
    const mine = world.units.find((u) => u.team === 'enemy' && !u.canGather)!;

    const n = selectAllVisibleSameType(world, mine.typeId);

    expect(n).toBeGreaterThan(0);
    expect(selectedTeams(world)).toEqual(['enemy']);
  });

  it('Tab cycles through the unit types of its own selection', () => {
    const world = guestWorld();
    const types = new Set<string>();
    for (const u of world.units) {
      if (u.team === 'enemy' && !types.has(u.typeId)) {
        types.add(u.typeId);
        u.selected = true;
      }
    }
    expect(types.size).toBeGreaterThan(1);

    const step = stepSubgroup(world, null, 1);

    expect(step).not.toBeNull();
    const byId = new Map(world.units.map((u) => [u.id, u]));
    expect(step!.ids.every((id) => byId.get(id)!.team === 'enemy')).toBe(true);
  });

  it('double-tapping a group key centres on its own units', () => {
    const world = guestWorld();
    const mine = world.units.filter((u) => u.team === 'enemy').slice(0, 3);
    const center = groupCenter(world, mine.map((u) => u.id));
    expect(center).not.toBeNull();
    expect(center!.x).toBeCloseTo(mine.reduce((s, u) => s + u.x, 0) / mine.length);
  });

  it('Home goes to its own keep', () => {
    const world = guestWorld();
    const keep = world.buildings.find(
      (b) => b.team === 'enemy' && getBuildingType(b.typeId).isMainHall,
    )!;
    expect(findPlayerBasePoint(world)).toEqual({ x: keep.x, y: keep.y });
  });

  it('the hero bar shows its own hero, not the host hero', () => {
    const world = guestWorld();
    const own = heroForSpecies(world.enemySpeciesId)!;
    expect(heroHudState(world)).toMatchObject({ kind: 'recruit', id: own.id });

    world.enemyWallet.gold += 1000;
    world.enemyWallet.magic_crystals += 1000;
    expect(recruitHero(world, 'enemy')).toBe(true);
    expect(heroHudState(world)).toMatchObject({ kind: 'live', name: expect.any(String) });
  });
});

describe('the host seat is unchanged', () => {
  it('still recalls, selects and homes on the player team', () => {
    const world = createBattlefieldWorld('brutes', 'normal', 'crossing', 7, 'nobles', true);
    tickFog(world, world.fog);
    const groups = createControlGroups();
    for (const u of world.units) u.selected = u.team === 'player';
    assignControlGroup(world, groups, 2);
    clearSelection(world);
    expect(recallControlGroup(world, groups, 2)).toBeGreaterThan(0);
    expect(selectedTeams(world)).toEqual(['player']);

    const keep = world.buildings.find(
      (b) => b.team === 'player' && getBuildingType(b.typeId).isMainHall,
    )!;
    expect(findPlayerBasePoint(world)).toEqual({ x: keep.x, y: keep.y });
  });
});
