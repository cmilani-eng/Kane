/**
 * CORE fragments — capturable map relics (GDD: shattered KANE CORE).
 * Claiming fires pulse/burst FX for presentation.
 */
import { MAP } from '../../config/balance';
import { dist } from '../math';
import { pushCombatFx } from './battlefieldCombatFx';
import { walletOf } from './battlefieldEconomy';
import { rivalTeam, type BattlefieldTeam, type BattlefieldWorld } from './battlefieldWorld';

export const CORE_FRAGMENT = {
  captureRange: 78,
  captureMs: 2800,
  radius: 22,
  claimCrystals: 8,
  /** Own this many fragments to start the victory hold clock. */
  holdNeeded: 2,
  /** Hold duration to win once threshold is met (Wardstone analog). */
  holdWinMs: 60_000,
} as const;

export interface CoreFragment {
  id: number;
  x: number;
  y: number;
  radius: number;
  owner: BattlefieldTeam | 'neutral';
  captureTeam: BattlefieldTeam | null;
  captureProgress: number;
}

export function seedCoreFragments(
  world: BattlefieldWorld,
  spots?: Array<{ x: number; y: number }>,
): void {
  const list =
    spots ??
    [
      { x: MAP.width * 0.42, y: MAP.height * 0.48 },
      { x: MAP.width * 0.58, y: MAP.height * 0.42 },
      { x: MAP.width * 0.5, y: MAP.height * 0.62 },
    ];
  world.coreFragments = list.map((p, i) => ({
    id: 9000 + i,
    x: p.x,
    y: p.y,
    radius: CORE_FRAGMENT.radius,
    owner: 'neutral' as const,
    captureTeam: null,
    captureProgress: 0,
  }));
}

export function teamPresent(
  world: BattlefieldWorld,
  f: CoreFragment,
): { player: number; enemy: number } {
  let player = 0;
  let enemy = 0;
  for (const u of world.units) {
    if (u.hp <= 0) continue;
    if (dist(u.x, u.y, f.x, f.y) > CORE_FRAGMENT.captureRange) continue;
    if (u.team === 'player') player++;
    else if (u.team === 'enemy') enemy++;
  }
  return { player, enemy };
}

export function countOwnedCores(
  world: BattlefieldWorld,
  team: BattlefieldTeam,
): number {
  let n = 0;
  for (const f of world.coreFragments ?? []) {
    if (f.owner === team) n++;
  }
  return n;
}

/** Tick victory-hold clocks (Wardstone-style accumulate / 2× decay). */
export function tickCoreHoldTimers(world: BattlefieldWorld, dtMs: number): void {
  if (world.playerCoreHoldMs == null) world.playerCoreHoldMs = 0;
  if (world.enemyCoreHoldMs == null) world.enemyCoreHoldMs = 0;
  const needed = CORE_FRAGMENT.holdNeeded;
  for (const team of ['player', 'enemy'] as const) {
    const owned = countOwnedCores(world, team);
    if (owned >= needed) {
      if (team === 'player') world.playerCoreHoldMs += dtMs;
      else world.enemyCoreHoldMs += dtMs;
    } else if (team === 'player') {
      world.playerCoreHoldMs = Math.max(0, world.playerCoreHoldMs - dtMs * 2);
    } else {
      world.enemyCoreHoldMs = Math.max(0, world.enemyCoreHoldMs - dtMs * 2);
    }
  }
}

export type CoreHoldBannerState = {
  visible: boolean;
  /** Whose hold clock is shown: the viewer's own, or their rival's. */
  side: 'mine' | 'rival' | null;
  owned: number;
  needed: number;
  /** ms remaining until that side wins. */
  remainMs: number;
  totalMs: number;
};

/** Glanceable victory-hold banner payload (only while a side is at threshold). */
export function coreHoldBannerState(world: BattlefieldWorld): CoreHoldBannerState {
  const needed = CORE_FRAGMENT.holdNeeded;
  const totalMs = CORE_FRAGMENT.holdWinMs;
  const mineOwned = countOwnedCores(world, world.controlTeam);
  const rivalOwned = countOwnedCores(world, rivalTeam(world));
  const host = world.controlTeam === 'player';
  const mineMs = (host ? world.playerCoreHoldMs : world.enemyCoreHoldMs) ?? 0;
  const rivalMs = (host ? world.enemyCoreHoldMs : world.playerCoreHoldMs) ?? 0;

  if (mineOwned >= needed) {
    return {
      visible: true,
      side: 'mine',
      owned: mineOwned,
      needed,
      remainMs: Math.max(0, totalMs - mineMs),
      totalMs,
    };
  }
  if (rivalOwned >= needed) {
    return {
      visible: true,
      side: 'rival',
      owned: rivalOwned,
      needed,
      remainMs: Math.max(0, totalMs - rivalMs),
      totalMs,
    };
  }
  return {
    visible: false,
    side: null,
    owned: 0,
    needed,
    remainMs: totalMs,
    totalMs,
  };
}

function formatHoldClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Why the CORE line is gold, pink, or blue. Presentation translates the words. */
export type CoreHudTone =
  | 'win'
  | 'lose'
  | 'capture'
  | 'contest'
  | 'enemyCapture'
  | 'idle';

export interface CoreHudModel {
  ours: number;
  theirs: number;
  open: number;
  tone: CoreHudTone;
  pct: number;
  owned: number;
  needed: number;
  clock: string;
}

/** Compact HUD facts for CORE ownership + active hold/contest. */
export function coreHudModel(world: BattlefieldWorld): CoreHudModel | null {
  const list = world.coreFragments ?? [];
  if (list.length === 0) return null;

  const mine = world.controlTeam;
  const rival = rivalTeam(world);
  let ours = 0;
  let theirs = 0;
  let open = 0;
  let best: CoreHudEvent | null = null;

  for (const f of list) {
    if (f.owner === mine) ours++;
    else if (f.owner === rival) theirs++;
    else open++;

    const { player, enemy } = teamPresent(world, f);
    if (player > 0 && enemy > 0) {
      best = preferCoreEvent(best, 3, { tone: 'contest', pct: 0, owned: 0, needed: 0, clock: '' });
      continue;
    }
    if (f.captureTeam === mine && f.captureProgress > 0.02) {
      best = preferCoreEvent(best, 2, {
        tone: 'capture',
        pct: Math.floor(f.captureProgress * 100),
        owned: 0,
        needed: 0,
        clock: '',
      });
      continue;
    }
    if (f.captureTeam === rival && f.captureProgress > 0.02) {
      best = preferCoreEvent(best, 1, {
        tone: 'enemyCapture',
        pct: Math.floor(f.captureProgress * 100),
        owned: 0,
        needed: 0,
        clock: '',
      });
    }
  }

  const banner = coreHoldBannerState(world);
  if (banner.visible && banner.side === 'mine') {
    best = preferCoreEvent(best, 4, {
      tone: 'win',
      pct: 0,
      owned: banner.owned,
      needed: banner.needed,
      clock: formatHoldClock(banner.remainMs),
    });
  } else if (banner.visible && banner.side === 'rival') {
    best = preferCoreEvent(best, 4, {
      tone: 'lose',
      pct: 0,
      owned: banner.owned,
      needed: banner.needed,
      clock: formatHoldClock(banner.remainMs),
    });
  }

  const patch = best?.patch ?? {
    tone: 'idle' as const,
    pct: 0,
    owned: 0,
    needed: 0,
    clock: '',
  };
  return { ours, theirs, open, ...patch };
}

type CoreHudEvent = {
  priority: number;
  patch: Omit<CoreHudModel, 'ours' | 'theirs' | 'open'>;
};

function preferCoreEvent(
  best: CoreHudEvent | null,
  priority: number,
  patch: CoreHudEvent['patch'],
): CoreHudEvent {
  if (!best || best.priority < priority) return { priority, patch };
  return best;
}

function claimBurst(
  world: BattlefieldWorld,
  f: CoreFragment,
  team: BattlefieldTeam,
): void {
  const color = team === world.controlTeam ? 0x7ec8ff : 0xe87aa8;
  pushCombatFx(world, 'core_burst', f.x, f.y, color, f.radius * 2.2, 520);
  // Extra spark rings
  pushCombatFx(world, 'core_pulse', f.x, f.y, 0xfff8e8, f.radius * 1.4, 280);
  walletOf(world, team).magic_crystals += CORE_FRAGMENT.claimCrystals;
  world.coreClaimFlashMs = 200;
}

export function tickCoreFragments(world: BattlefieldWorld, dtMs: number): void {
  if (!world.coreFragments) world.coreFragments = [];
  if (world.coreClaimFlashMs > 0) {
    world.coreClaimFlashMs = Math.max(0, world.coreClaimFlashMs - dtMs);
  }

  for (const f of world.coreFragments) {
    const { player, enemy } = teamPresent(world, f);
    let contester: BattlefieldTeam | null = null;
    if (player > 0 && enemy === 0) contester = 'player';
    else if (enemy > 0 && player === 0) contester = 'enemy';

    if (contester && contester !== f.owner) {
      if (f.captureTeam !== contester) {
        f.captureTeam = contester;
        f.captureProgress = 0;
      }
      const prev = f.captureProgress;
      f.captureProgress = Math.min(
        1,
        f.captureProgress + dtMs / CORE_FRAGMENT.captureMs,
      );
      // Soft pulse while contesting (throttle via progress notches)
      if (Math.floor(prev * 4) !== Math.floor(f.captureProgress * 4)) {
        const c = contester === world.controlTeam ? 0x7ec8ff : 0xe87aa8;
        pushCombatFx(
          world,
          'core_pulse',
          f.x,
          f.y,
          c,
          f.radius * (1.1 + f.captureProgress),
          220,
        );
      }
      if (f.captureProgress >= 1) {
        f.owner = contester;
        f.captureProgress = 0;
        f.captureTeam = null;
        claimBurst(world, f, contester);
      }
    } else if (!contester) {
      f.captureTeam = null;
      f.captureProgress = Math.max(
        0,
        f.captureProgress - dtMs / CORE_FRAGMENT.captureMs,
      );
    }
  }

  tickCoreHoldTimers(world, dtMs);
}
