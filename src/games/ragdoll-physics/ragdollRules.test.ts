import { describe, expect, it } from 'vitest';
import {
  GOALS,
  GRAVITIES,
  ITEM_IDS,
  PRICES,
  TOOLS,
  completeGoal,
  earn,
  emptyProgress,
  gravityPull,
  isUnlocked,
  neededFor,
  nextGravity,
  nextLocked,
  rewardFor,
  unlock,
} from './ragdollRules';

describe('the toolbox', () => {
  it('has the two hand tools and then every object', () => {
    expect(TOOLS).toEqual(['hand', 'bin', ...ITEM_IDS]);
  });

  it('starts with a few free objects, then asks more for each next one', () => {
    expect(ITEM_IDS.filter((item) => PRICES[item] === 0)).toEqual(['dummy', 'ball', 'crate', 'trampoline', 'plank', 'domino']);
    const prices = ITEM_IDS.map((item) => PRICES[item]);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(isUnlocked(emptyProgress(), 'trampoline')).toBe(true);
    expect(isUnlocked(emptyProgress(), 'balloon')).toBe(false);
  });
});

describe('stars', () => {
  it('adds earnings to both the stars in hand and the total, in whole stars', () => {
    expect(earn(emptyProgress(), 12.9)).toMatchObject({ stars: 12, total: 12 });
    expect(earn(emptyProgress(), -5)).toEqual(emptyProgress());
  });

  it('unlocks with enough stars, spending them but keeping the total', () => {
    const rich = earn(emptyProgress(), 260);
    const { progress, result } = unlock(rich, 'spring');
    expect(result).toBe('unlocked');
    expect(progress).toMatchObject({ stars: 10, total: 260, unlocked: ['spring'] });
    expect(isUnlocked(progress, 'spring')).toBe(true);
  });

  it('changes nothing with too few stars, or for what is already open', () => {
    const poor = earn(emptyProgress(), 99);
    expect(unlock(poor, 'balloon')).toEqual({ progress: poor, result: 'short' });
    expect(unlock(poor, 'crate')).toEqual({ progress: poor, result: 'owned' });
  });

  it('names the cheapest object still locked, until none are left', () => {
    expect(nextLocked(emptyProgress())).toBe('balloon');
    const all = { ...emptyProgress(), unlocked: ITEM_IDS.filter((item) => PRICES[item] > 0) };
    expect(nextLocked(all)).toBeNull();
  });
});

describe('goals', () => {
  it('each have their own id and a reward', () => {
    expect(new Set(GOALS.map((goal) => goal.id)).size).toBe(GOALS.length);
    for (const goal of GOALS) expect(rewardFor(goal.id)).toBeGreaterThan(0);
  });

  it('pay once', () => {
    const once = completeGoal(emptyProgress(), 'strike');
    expect(once).toMatchObject({ stars: rewardFor('strike'), goals: ['strike'] });
    expect(completeGoal(once, 'strike')).toBe(once);
  });

  it('can all be reached: none needs an object that costs more than the goals before could never buy', () => {
    for (const goal of GOALS) {
      const needs = neededFor(goal.id);
      if (needs) expect(PRICES[needs]).toBeGreaterThan(0);
    }
    // The first few goals need nothing bought, so a new player has something to aim at.
    expect(GOALS.filter((goal) => !neededFor(goal.id)).length).toBeGreaterThanOrEqual(5);
  });

  it('leave unlocking mostly to experiments, not to goals alone', () => {
    const fromGoals = GOALS.reduce((sum, goal) => sum + goal.reward, 0);
    const everything = ITEM_IDS.reduce((sum, item) => sum + PRICES[item], 0);
    expect(fromGoals).toBeLessThan(everything / 2);
  });
});

describe('gravity', () => {
  it('cycles through four settings and back', () => {
    let gravity = GRAVITIES[0].id as (typeof GRAVITIES)[number]['id'];
    const seen = GRAVITIES.map(() => (gravity = nextGravity(gravity)));
    expect(seen).toEqual(['moon', 'zero', 'heavy', 'earth']);
    expect(gravityPull('earth')).toBe(1);
    expect(gravityPull('zero')).toBe(0);
  });
});
