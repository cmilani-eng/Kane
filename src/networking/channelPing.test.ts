import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChannelPing } from './channelPing';
import type { DataChannelLike } from './dataChannelTransport';

type MessageListener = (ev: { data: unknown }) => void;

/** Two channel ends; a message from one reaches the other after `latencyMs` of fake time. */
function pair(latencyMs: number) {
  const listeners = { a: new Set<MessageListener>(), b: new Set<MessageListener>() };
  const make = (me: 'a' | 'b'): DataChannelLike => {
    const other = me === 'a' ? 'b' : 'a';
    return {
      readyState: 'open',
      send(data: string) {
        setTimeout(() => {
          for (const listener of listeners[other]) listener({ data });
        }, latencyMs);
      },
      addEventListener(_type, listener) {
        listeners[me].add(listener);
      },
      removeEventListener(_type, listener) {
        listeners[me].delete(listener);
      },
    };
  };
  return { a: make('a'), b: make('b'), listeners };
}

describe('createChannelPing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('measures the round-trip when the other side answers', async () => {
    const { a, b } = pair(20);
    const mine = createChannelPing(a, 's1', () => Date.now());
    const theirs = createChannelPing(b, 's1', () => Date.now());
    const pending = mine.measure(3, 10, 500);
    await vi.advanceTimersByTimeAsync(500);
    await expect(pending).resolves.toBe(40);
    expect(mine.rttMs()).toBe(40);
    mine.stop();
    theirs.stop();
  });

  it('keeps the fastest sample, so one slow answer does not set the delay', async () => {
    const { a, listeners } = pair(0);
    const clock = { now: 0 };
    const mine = createChannelPing(a, 's1', () => clock.now);
    const sent: number[] = [];
    a.send = (data: string) => {
      sent.push((JSON.parse(data) as { n: number }).n);
    };
    const pending = mine.measure(2, 0, 500);
    await vi.advanceTimersByTimeAsync(1);
    const pong = (n: number): void => {
      for (const listener of listeners.a) listener({ data: JSON.stringify({ k: 'pong', s: 's1', n }) });
    };
    clock.now = 300;
    pong(sent[0]!);
    // The second ping left at 0 too, but pretend its answer was quick: restart its clock.
    clock.now = 15;
    pong(sent[1]!);
    await expect(pending).resolves.toBe(15);
    mine.stop();
  });

  it('gives null when nobody answers, and ignores pongs it did not ask for', async () => {
    const { a, listeners } = pair(0);
    a.send = () => undefined;
    const mine = createChannelPing(a, 's1', () => Date.now());
    const pending = mine.measure(2, 10, 100);
    for (const listener of listeners.a) {
      listener({ data: JSON.stringify({ k: 'pong', s: 's1', n: 999 }) });
      listener({ data: JSON.stringify({ k: 'pong', s: 'other', n: 1 }) });
    }
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toBeNull();
    expect(mine.rttMs()).toBeNull();
    mine.stop();
  });

  it('keeps a live reading while probing', async () => {
    const { a, b } = pair(30);
    const mine = createChannelPing(a, 's1', () => Date.now());
    const theirs = createChannelPing(b, 's1', () => Date.now());
    mine.startProbe(1000);
    await vi.advanceTimersByTimeAsync(1100);
    expect(mine.rttMs()).toBe(60);
    mine.stop();
    theirs.stop();
  });
});
