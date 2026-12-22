/**
 * Is it fair? Stand-in players of different skill play whole runs (zombieBot.testkit.ts). The
 * numbers are loose on purpose: they catch a change that makes wave 1 deadly or the giant
 * unbeatable, not a tweak to one zombie's health.
 */
import { describe, expect, it } from 'vitest';
import { playWaves, type Bot } from './zombieBot.testkit';
import { BOSS_WAVE } from './zombieWaves';

const SEEDS = [1, 2, 3, 4];
const wavesReached = (bot: Bot, maxWave: number): number[] => SEEDS.map((seed) => playWaves(bot, seed, maxWave).wave);

describe('how far players get', () => {
  it('nobody holds the fence without shooting', () => {
    const idle: Bot = { aimTime: 1e9, headRate: 0, missRate: 0, takesBalloons: false };
    for (const seed of SEEDS) {
      const run = playWaves(idle, seed, 5);
      expect(run.over).toBe(true);
      expect(run.wave).toBe(1);
    }
  });

  it('a slow beginner who rarely finds the head still sees the first few kinds', () => {
    const beginner: Bot = { aimTime: 1.2, headRate: 0.25, missRate: 0.3, takesBalloons: false };
    for (const wave of wavesReached(beginner, 12)) expect(wave).toBeGreaterThanOrEqual(3);
  });

  it('a steady player gets well into the index', () => {
    const steady: Bot = { aimTime: 0.9, headRate: 0.45, missRate: 0.2, takesBalloons: true };
    for (const wave of wavesReached(steady, 14)) expect(wave).toBeGreaterThanOrEqual(6);
  });

  it('a sharp player can beat the giant\'s wave', () => {
    const sharp: Bot = { aimTime: 0.5, headRate: 0.95, missRate: 0.02, takesBalloons: true };
    for (const wave of wavesReached(sharp, BOSS_WAVE)) expect(wave).toBeGreaterThan(BOSS_WAVE);
  });

  it('but the waves do end everyone eventually', () => {
    const sharp: Bot = { aimTime: 0.5, headRate: 0.95, missRate: 0.02, takesBalloons: true };
    expect(playWaves(sharp, 1, 60).over).toBe(true);
  });
});
