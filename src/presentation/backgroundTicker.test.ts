import { describe, expect, it, vi } from 'vitest';
import { createBackgroundTicker } from './backgroundTicker';

function fakeWorker() {
  return { onmessage: null as ((ev: MessageEvent) => unknown) | null, terminate: vi.fn() };
}

describe('createBackgroundTicker', () => {
  it('calls onTick for each worker message until stopped', () => {
    const worker = fakeWorker();
    const onTick = vi.fn();
    const ticker = createBackgroundTicker(onTick, 50, () => worker);
    expect(ticker.start()).toBe(true);
    worker.onmessage?.({} as MessageEvent);
    worker.onmessage?.({} as MessageEvent);
    expect(onTick).toHaveBeenCalledTimes(2);
    ticker.stop();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.onmessage).toBeNull();
  });

  it('starts one worker only, and a new one after a stop', () => {
    const make = vi.fn(fakeWorker);
    const ticker = createBackgroundTicker(() => undefined, 50, make);
    ticker.start();
    ticker.start();
    expect(make).toHaveBeenCalledTimes(1);
    ticker.stop();
    ticker.stop();
    ticker.start();
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('reports false when the browser will not start a worker', () => {
    const ticker = createBackgroundTicker(
      () => undefined,
      50,
      () => {
        throw new Error('blocked');
      },
    );
    expect(ticker.start()).toBe(false);
    ticker.stop();
  });
});
