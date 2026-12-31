import { describe, expect, it } from 'vitest';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import { clearRejoin, loadRejoin, REJOIN_MAX_AGE_MS, saveRejoinPos, saveRejoinStart, saveRejoinTick } from './rejoinStore';

function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}
const order = (x: number) => ({ kind: 'move', team: 'player', unitIds: [1], x, y: 0 }) as unknown as BattleCommand;
const pos = (ranThrough: number, at: number) => ({ ranThrough, readyT: ranThrough + 4, startDelay: 4, sent: [], delay: 4, at });

describe('rejoinStore', () => {
  it('gives back the start, the position and the orders through the last tick run', () => {
    const store = memoryStore();
    store.map.set('other', 'kept');
    saveRejoinStart({ code: 'ABCD' }, store);
    saveRejoinTick(5, [order(1)], store);
    saveRejoinTick(9, [order(2)], store);
    saveRejoinPos(pos(8, 1000), store);
    const state = loadRejoin<{ code: string }>(1000 + REJOIN_MAX_AGE_MS, store);
    expect(state?.start).toEqual({ code: 'ABCD' });
    expect(state?.pos.ranThrough).toBe(8);
    // Tick 9 was logged but the position was not: it did not finish before the reload.
    expect([...state!.ticks.keys()]).toEqual([5]);
    clearRejoin(store);
    expect([...store.map.keys()]).toEqual(['other']);
  });

  it('gives nothing for a match left too long ago, or one that never ran a tick', () => {
    const store = memoryStore();
    saveRejoinStart({ code: 'ABCD' }, store);
    expect(loadRejoin(0, store)).toBeNull();
    saveRejoinPos(pos(8, 1000), store);
    expect(loadRejoin(1001 + REJOIN_MAX_AGE_MS, store)).toBeNull();
  });

  it('a new match drops the old log', () => {
    const store = memoryStore();
    saveRejoinStart({ code: 'OLD1' }, store);
    saveRejoinTick(3, [order(1)], store);
    saveRejoinStart({ code: 'NEW1' }, store);
    saveRejoinPos(pos(10, 0), store);
    expect(loadRejoin(0, store)?.ticks.size).toBe(0);
  });
});
