/**
 * In a two-player match the guest plays the enemy seat (`world.controlTeam === 'enemy'`).
 * Every selection helper the battle scene calls must follow that seat, not assume
 * the host's `player` team.
 */
import { describe, expect, it } from 'vitest';
import { getBuildingType } from '../../data/buildings';
import { heroForSpecies } from '../../data/heroes';
import { buildSelectionView } from '../../presentation/ui/selectionPanel';
import { countVisibleEnemies } from '../../presentation/ui/minimapEnemyCountTip';
import { minimapHeroStatus } from '../../presentation/ui/minimapHeroStatusTip';
import {
  assignControlGroup,
  createControlGroups,
  recallControlGroup,
} from './battlefieldOrders';
import { createAiState } from './battlefieldAi';
import { damageBuilding } from './battlefieldBuildings';
import { tickBattlefieldCombat } from './battlefieldCombat';
import { applyBattleCommand } from './battlefieldCommands';
import { coreHoldBannerState, coreHudModel } from './battlefieldCoreFragments';
import { tickBattlefieldEconomy } from './battlefieldEconomy';
import { tickFog } from './battlefieldFog';
import { battlefieldHash } from './battlefieldHash';
import { heroHudState, recruitHero, tickHeroes } from './battlefieldHeroes';
import { groupCenter } from './battlefieldGroupFocus';
import { stepSubgroup } from './battlefieldSubgroups';
import { tickProduction } from './battlefieldProduction';
import { stepBattlefieldSim } from './battlefieldSimStep';
import { createTutorialState, tickTutorial } from './battlefieldTutorial';
import { matchEndReason } from './battlefieldVictory';
import { listIdleMilitary, nearestIdleArmyThreatArrow } from './idleMilitary';
import { countLivingWorkers, listIdleWorkers } from './idleWorkers';
import { findPlayerBasePoint } from './playerBase';
import { selectAllVisibleMilitary } from './selectMilitary';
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

describe('what the guest sees', () => {
  it('selects its own army and idle units, never the host units', () => {
    const world = guestWorld();
    expect(selectAllVisibleMilitary(world)).toBeGreaterThan(0);
    expect(selectedTeams(world)).toEqual(['enemy']);
    expect(new Set([...listIdleWorkers(world), ...listIdleMilitary(world)].map((u) => u.team))).toEqual(new Set(['enemy']));
    expect(countLivingWorkers(world)).toBe(world.units.filter((u) => u.team === 'enemy' && u.canGather).length);
  });

  it('counts the host army as the enemy, and points at it', () => {
    const world = guestWorld();
    for (const u of world.units) if (u.team === 'player') u.hp = 0;
    expect(countVisibleEnemies(world)).toBe(0);
    expect(nearestIdleArmyThreatArrow(world)).toBeNull();
  });

  it('keeps its own kills, losses, buildings lost, training, income and orders', () => {
    const world = guestWorld();
    const dies = (team: string) => (world.units.find((u) => u.team === team && !u.canGather && u.hp > 0)!.hp = 0);
    dies('player');
    dies('player');
    dies('enemy');
    tickBattlefieldCombat(world, 50);
    expect([world.playerUnitKills, world.playerUnitLosses]).toEqual([2, 1]);

    const hallOf = (team: string) => world.buildings.find((b) => b.team === team && getBuildingType(b.typeId).isMainHall)!;
    const actions = world.playerActions;
    for (const team of ['player', 'enemy'] as const) {
      const hall = hallOf(team);
      const typeId = getBuildingType(hall.typeId).trains[0]!;
      applyBattleCommand(world, { team, unitIds: [], kind: 'train', buildingId: hall.id, typeId });
    }
    expect(world.playerActions).toBe(actions + 1);
    tickProduction(world, 60_000);
    expect(world.playerUnitsTrained).toBe(1);

    const worker = world.units.find((u) => u.team === 'enemy' && u.canGather)!;
    const pile = world.stockpiles.find((p) => p.team === 'enemy')!;
    Object.assign(worker, { x: pile.x, y: pile.y, carrying: 8, carryingResource: 'gold' });
    tickBattlefieldEconomy(world);
    expect(world.playerGoldGathered).toBe(8);

    damageBuilding(world, hallOf('player'), 1e9);
    expect(world.playerBuildingsLost).toBe(0);
    damageBuilding(world, hallOf('enemy'), 1e9);
    expect(world.playerBuildingsLost).toBe(1);
  });

  it('is warned when its own keep is hit, not when it hits the host', () => {
    const world = guestWorld();
    const strike = (team: string): number => {
      const attacker = world.units.find((u) => u.team === team && !u.canGather)!;
      const keep = world.buildings.find((b) => b.team !== team && getBuildingType(b.typeId).isMainHall)!;
      Object.assign(attacker, { x: keep.x, y: keep.y + 1, attackTargetId: keep.id, attackCd: 0 });
      tickBattlefieldCombat(world, 50);
      return world.underAttackAlert.chipLifeMs ?? 0;
    };
    expect(strike('enemy')).toBe(0);
    expect(strike('player')).toBeGreaterThan(0);
  });

  it('reads the CORE hold and the reason for the result from its own side', () => {
    const world = guestWorld();
    for (const f of world.coreFragments) f.owner = 'enemy';
    expect(coreHoldBannerState(world).side).toBe('mine');
    expect(coreHudModel(world)).toMatchObject({ ours: world.coreFragments.length, theirs: 0, tone: 'win' });
    world.enemyCoreHoldMs = 1e9;
    expect(matchEndReason(world, 'victory')).toBe('core_hold');
    expect(matchEndReason(world, 'defeat')).toBe('keep');
  });

  it('pays from its own purse in the building panel', () => {
    const world = guestWorld();
    Object.assign(world.wallet, { gold: 0, magic_crystals: 0 });
    Object.assign(world.enemyWallet, { gold: 9999, magic_crystals: 9999 });
    const keep = world.buildings.find((b) => b.team === 'enemy' && getBuildingType(b.typeId).isMainHall)!;
    const view = buildSelectionView(world, keep, [], false);
    if (view.kind !== 'building') throw new Error('expected a building view');
    expect(view.trains.every((option) => option.canPay)).toBe(true);
    expect(view.places.length).toBeGreaterThan(0);
  });

  it('follows its own hero on the minimap', () => {
    const world = guestWorld();
    Object.assign(world.enemyWallet, { gold: 9999, magic_crystals: 9999 });
    Object.assign(world.wallet, { gold: 9999, magic_crystals: 9999 });
    recruitHero(world, 'player');
    expect(minimapHeroStatus(world).kind).toBe('ready');
    recruitHero(world, 'enemy');
    expect(minimapHeroStatus(world).kind).toBe('live');
    const hero = world.units.find((u) => u.id === world.enemyHeroRuntime!.unitId)!;
    hero.hp = 0;
    tickBattlefieldCombat(world, 50);
    tickHeroes(world, 50);
    expect(minimapHeroStatus(world).kind).toBe('down');
  });

  it('ticks off a tutorial step for its own workers only', () => {
    const world = guestWorld();
    const state = createTutorialState();
    const gathers = (team: string) => (world.units.find((u) => u.team === team && u.canGather)!.gatherNodeId = 1);
    gathers('player');
    tickTutorial(world, state, 50);
    expect(state.seenGather).toBe(false);
    gathers('enemy');
    tickTutorial(world, state, 50);
    expect(state.seenGather).toBe(true);
  });

  it('never changes the match itself: both seats end in the same state', () => {
    const play = (seat: 'player' | 'enemy'): string => {
      const world = createBattlefieldWorld('brutes', 'normal', 'crossing', 7, 'nobles', true);
      world.controlTeam = seat;
      const ai = createAiState('normal');
      for (const team of ['player', 'enemy'] as const) {
        const hall = world.buildings.find((b) => b.team === team && getBuildingType(b.typeId).isMainHall)!;
        applyBattleCommand(world, { team, unitIds: [], kind: 'train', buildingId: hall.id, typeId: getBuildingType(hall.typeId).trains[0]! });
        applyBattleCommand(world, { team, unitIds: [], kind: 'recruit' });
        const army = world.units.filter((u) => u.team === team && !u.canGather).map((u) => u.id);
        applyBattleCommand(world, { team, unitIds: army, kind: 'move', x: 1200, y: 800 });
      }
      for (let tick = 0; tick < 1200; tick++) stepBattlefieldSim(world, ai);
      return battlefieldHash(world);
    };
    expect(play('enemy')).toBe(play('player'));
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
