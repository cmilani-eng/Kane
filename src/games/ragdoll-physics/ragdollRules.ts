/**
 * Ragdoll Physics — the toolbox: what there is, what it costs in stars, the experiment goals, and
 * the rules for earning and unlocking. Pure: no Phaser, no storage.
 *
 * Called by: ragdollReferee.ts, ragdollStore.ts, ragdollControls.ts, ragdollLayout.ts,
 * ragdollHud.ts, ragdollPanels.ts, RagdollPhysicsScene.ts
 * Tested by: ragdollRules.test.ts
 */
/** Everything that can be put in the room, in toolbox order: the free ones, then by price. */
export const ITEM_IDS = [
  'dummy',
  'ball',
  'crate',
  'trampoline',
  'plank',
  'domino',
  'balloon',
  'bowling',
  'mat',
  'fan',
  'weight',
  'bumper',
  'spring',
  'ice',
  'seesaw',
  'conveyor',
  'spinner',
  'rope',
  'magnet',
  'wrecker',
  'rocket',
  'tornado',
  'boom',
  'portal',
  'cannon',
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** What it costs to unlock each one; the first six are free. */
export const PRICES: Record<ItemId, number> = {
  dummy: 0,
  ball: 0,
  crate: 0,
  trampoline: 0,
  plank: 0,
  domino: 0,
  balloon: 100,
  bowling: 125,
  mat: 140,
  fan: 150,
  weight: 200,
  bumper: 225,
  spring: 250,
  ice: 300,
  seesaw: 325,
  conveyor: 350,
  spinner: 375,
  rope: 400,
  magnet: 500,
  wrecker: 600,
  rocket: 650,
  tornado: 700,
  boom: 800,
  portal: 900,
  cannon: 1000,
};

/** The toolbox: the two hands-only tools, then every object. */
export const TOOLS = ['hand', 'bin', ...ITEM_IDS] as const;
export type Tool = (typeof TOOLS)[number];

export const isItem = (tool: Tool): tool is ItemId => tool !== 'hand' && tool !== 'bin';

export const GOALS = [
  { id: 'liftoff', reward: 40 },
  { id: 'crowd', reward: 30 },
  { id: 'strike', reward: 40 },
  { id: 'bounce', reward: 60 },
  { id: 'spin', reward: 70 },
  { id: 'hangtime', reward: 100, needs: 'balloon' },
  { id: 'balloons', reward: 80, needs: 'balloon' },
  { id: 'windy', reward: 70, needs: 'fan' },
  { id: 'heavy', reward: 80, needs: 'weight' },
  { id: 'skyhigh', reward: 80, needs: 'spring' },
  { id: 'skater', reward: 90, needs: 'ice' },
  { id: 'magnet', reward: 100, needs: 'magnet' },
  { id: 'rocket', reward: 120, needs: 'rocket' },
  { id: 'cannonball', reward: 150, needs: 'cannon' },
] as const satisfies readonly { id: string; reward: number; needs?: ItemId }[];
export type GoalId = (typeof GOALS)[number]['id'];

export const GOAL_IDS: readonly GoalId[] = GOALS.map((goal) => goal.id);
export const rewardFor = (id: GoalId): number => GOALS.find((goal) => goal.id === id)?.reward ?? 0;
export const neededFor = (id: GoalId): ItemId | undefined => {
  const goal = GOALS.find((entry) => entry.id === id);
  return goal && 'needs' in goal ? goal.needs : undefined;
};

/** The gravity button steps through these. `pull` is in multiples of normal gravity. */
export const GRAVITIES = [
  { id: 'earth', pull: 1 },
  { id: 'moon', pull: 0.3 },
  { id: 'zero', pull: 0 },
  { id: 'heavy', pull: 1.8 },
] as const;
export type GravityId = (typeof GRAVITIES)[number]['id'];

export const gravityPull = (id: GravityId): number => GRAVITIES.find((g) => g.id === id)?.pull ?? 1;

export const nextGravity = (id: GravityId): GravityId =>
  GRAVITIES[(GRAVITIES.findIndex((g) => g.id === id) + 1) % GRAVITIES.length].id;

export interface Progress {
  /** Stars in hand, spent on unlocking. */
  stars: number;
  /** Every star ever earned. */
  total: number;
  /** Objects bought with stars. The free ones are not listed. */
  unlocked: ItemId[];
  goals: GoalId[];
  sound: boolean;
}

export const emptyProgress = (): Progress => ({ stars: 0, total: 0, unlocked: [], goals: [], sound: true });

export const isUnlocked = (progress: Progress, item: ItemId): boolean =>
  PRICES[item] === 0 || progress.unlocked.includes(item);

export function earn(progress: Progress, stars: number): Progress {
  const gain = Math.max(0, Math.floor(stars));
  return gain === 0 ? progress : { ...progress, stars: progress.stars + gain, total: progress.total + gain };
}

/** Marks a goal done and pays for it. A goal already done pays nothing. */
export function completeGoal(progress: Progress, goal: GoalId): Progress {
  if (progress.goals.includes(goal)) return progress;
  return { ...earn(progress, rewardFor(goal)), goals: GOAL_IDS.filter((id) => id === goal || progress.goals.includes(id)) };
}

export type UnlockResult = 'unlocked' | 'owned' | 'short';

export function unlock(progress: Progress, item: ItemId): { progress: Progress; result: UnlockResult } {
  if (isUnlocked(progress, item)) return { progress, result: 'owned' };
  const price = PRICES[item];
  if (progress.stars < price) return { progress, result: 'short' };
  return {
    progress: {
      ...progress,
      stars: progress.stars - price,
      unlocked: ITEM_IDS.filter((id) => id === item || progress.unlocked.includes(id)),
    },
    result: 'unlocked',
  };
}

/** The cheapest object still locked, or null once everything is open. */
export const nextLocked = (progress: Progress): ItemId | null =>
  ITEM_IDS.find((item) => !isUnlocked(progress, item)) ?? null;
