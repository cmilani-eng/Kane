/**
 * Buildings — placement validation, construction tick, collision, drop-off sync.
 */
import { MAP } from '../../config/balance';
import {
  getBuildingType,
  type BuildingTypeId,
} from '../../data/buildings';
import type { ResourceWallet } from '../../data/resources';
import { dist } from '../math';
import { spawnDeathFx } from './battlefieldCombatFx';
import { defaultRallyFor } from './battlefieldRally';
import {
  recordPlayerAction,
  type BattlefieldBuilding,
  type BattlefieldTeam,
  type BattlefieldWorld,
} from './battlefieldWorld';
import { walletOf } from './battlefieldEconomy';

export function canAfford(
  wallet: ResourceWallet,
  cost: Partial<ResourceWallet>,
): boolean {
  if ((cost.gold ?? 0) > wallet.gold) return false;
  if ((cost.magic_crystals ?? 0) > wallet.magic_crystals) return false;
  return true;
}

export function pay(
  wallet: ResourceWallet,
  cost: Partial<ResourceWallet>,
): boolean {
  if (!canAfford(wallet, cost)) return false;
  wallet.gold -= cost.gold ?? 0;
  wallet.magic_crystals -= cost.magic_crystals ?? 0;
  return true;
}

/** Refund gold / crystals (e.g. cancelled production). */
export function refund(
  wallet: ResourceWallet,
  cost: Partial<ResourceWallet>,
): void {
  wallet.gold += cost.gold ?? 0;
  wallet.magic_crystals += cost.magic_crystals ?? 0;
}

export function buildingBlocks(
  world: BattlefieldWorld,
  x: number,
  y: number,
  radius: number,
  ignoreId?: number,
): boolean {
  if (
    x - radius < 20 ||
    y - radius < 20 ||
    x + radius > MAP.width - 20 ||
    y + radius > MAP.height - 20
  ) {
    return true;
  }
  for (const b of world.buildings) {
    if (ignoreId != null && b.id === ignoreId) continue;
    if (dist(b.x, b.y, x, y) < b.radius + radius + 8) return true;
  }
  for (const u of world.units) {
    if (dist(u.x, u.y, x, y) < u.radius + radius * 0.5) return true;
  }
  for (const n of world.nodes) {
    if (dist(n.x, n.y, x, y) < n.radius + radius) return true;
  }
  return false;
}

/**
 * Snap a placement point to tile centers (MAP.tile).
 * Mobile-friendly: finger drag settles on a stable grid cell.
 */
export function snapBuildingWorld(
  x: number,
  y: number,
  radius = 0,
): { x: number; y: number } {
  const t = MAP.tile;
  let sx = Math.floor(x / t) * t + t / 2;
  let sy = Math.floor(y / t) * t + t / 2;
  const pad = Math.max(20 + radius, t);
  sx = Math.min(MAP.width - pad, Math.max(pad, sx));
  sy = Math.min(MAP.height - pad, Math.max(pad, sy));
  return { x: sx, y: sy };
}

export function placeBuilding(
  world: BattlefieldWorld,
  team: BattlefieldTeam,
  typeId: BuildingTypeId,
  x: number,
  y: number,
): BattlefieldBuilding | null {
  const def = getBuildingType(typeId);
  const snapped = snapBuildingWorld(x, y, def.radius);
  x = snapped.x;
  y = snapped.y;
  if (buildingBlocks(world, x, y, def.radius)) return null;
  const wallet = walletOf(world, team);
  if (!pay(wallet, def.cost)) return null;

  const complete = def.buildMs <= 0;
  const b: BattlefieldBuilding = {
    id: world.nextId++,
    team,
    typeId,
    name: def.name,
    x,
    y,
    radius: def.radius,
    maxHp: def.maxHp,
    hp: def.maxHp,
    buildProgress: complete ? 1 : 0,
    buildMs: def.buildMs,
    complete,
    isDropOff: def.isDropOff,
    color: def.color,
    accent: def.accent,
    trainQueue: [],
    trainProgressMs: 0,
    ...defaultRallyFor({ x, y, radius: def.radius }),
  };
  world.buildings.push(b);
  if (complete && team === world.controlTeam) world.playerBuildingsRaised += 1;
  if (team === world.controlTeam) recordPlayerAction(world);
  syncStockpilesFromBuildings(world);
  return b;
}

/** Keep stockpile points aligned with completed drop-off buildings. */
export function syncStockpilesFromBuildings(world: BattlefieldWorld): void {
  for (const team of ['player', 'enemy'] as BattlefieldTeam[]) {
    const drop = world.buildings.find(
      (b) => b.team === team && b.isDropOff && b.complete,
    );
    let pile = world.stockpiles.find((s) => s.team === team);
    if (drop) {
      if (!pile) {
        pile = {
          id: world.nextId++,
          team,
          x: drop.x,
          y: drop.y,
          radius: drop.radius + 8,
        };
        world.stockpiles.push(pile);
      } else {
        pile.x = drop.x;
        pile.y = drop.y;
        pile.radius = drop.radius + 8;
      }
    }
  }
}

export function tickBuildings(world: BattlefieldWorld, dtMs: number): void {
  for (const b of world.buildings) {
    if (b.complete) continue;
    if (b.buildMs <= 0) {
      b.complete = true;
      b.buildProgress = 1;
      if (b.team === world.controlTeam) world.playerBuildingsRaised += 1;
      continue;
    }
    b.buildProgress = Math.min(1, b.buildProgress + dtMs / b.buildMs);
    if (b.buildProgress >= 1) {
      b.complete = true;
      if (b.team === world.controlTeam) world.playerBuildingsRaised += 1;
      syncStockpilesFromBuildings(world);
    }
  }
}

export function findBuildingAt(
  world: BattlefieldWorld,
  x: number,
  y: number,
  team?: BattlefieldTeam,
): BattlefieldBuilding | null {
  let best: BattlefieldBuilding | null = null;
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (team && b.team !== team) continue;
    const d = dist(b.x, b.y, x, y);
    if (d <= b.radius + 6 && d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

export function damageBuilding(
  world: BattlefieldWorld,
  b: BattlefieldBuilding,
  amount: number,
): void {
  b.hp -= amount;
  if (b.hp <= 0) {
    spawnDeathFx(world, b.x, b.y, b.radius, b.color);
    if (b.team === world.controlTeam) world.playerBuildingsLost += 1;
    const i = world.buildings.findIndex((x) => x.id === b.id);
    if (i >= 0) world.buildings.splice(i, 1);
    syncStockpilesFromBuildings(world);
  }
}
