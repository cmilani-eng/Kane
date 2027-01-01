import { describe, expect, it } from 'vitest';
import { createAutoStartReader } from './pickerAutoStart';

describe('createAutoStartReader', () => {
  it('gives the game named by a short link to the first picker', () => {
    const read = createAutoStartReader();

    expect(read('?game=skate-rush')).toBe('skate-rush');
  });

  it('gives nothing when the player comes back to the picker', () => {
    const read = createAutoStartReader();
    read('?game=skate-rush');

    expect(read('?game=skate-rush')).toBeNull();
    expect(read('?game=skate-rush')).toBeNull();
  });

  it('gives the fallback game when the address names none (a match to rejoin)', () => {
    const take = createAutoStartReader(() => 'kane');
    expect(take('')).toBe('kane');
    expect(take('')).toBeNull();
    expect(createAutoStartReader(() => 'kane')('?game=chess')).toBe('chess');
  });

  it('gives the game again after a reload, which makes a new reader', () => {
    createAutoStartReader()('?game=skate-rush');

    expect(createAutoStartReader()('?game=skate-rush')).toBe('skate-rush');
  });

  it('finds the game among other parameters', () => {
    const read = createAutoStartReader();

    expect(read('?utm_source=qr&game=chess-masters&lang=pt')).toBe('chess-masters');
  });

  it('lets only the first picker use the address, even when it names no game', () => {
    const read = createAutoStartReader();

    expect(read('')).toBeNull();
    expect(read('?game=kane')).toBeNull();
  });
});
