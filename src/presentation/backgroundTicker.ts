/**
 * A timer that keeps firing while the tab is hidden. A hidden tab gets no animation
 * frames and its own timers are slowed to about once a second, but a worker's timers
 * are not. A two-player battle uses this so that one player switching tabs does not
 * freeze the match for the other.
 *
 * The worker is a few bytes of inline script. If the browser will not start one,
 * `start()` returns false and the caller keeps its old behaviour.
 */
export interface BackgroundTicker {
  /** Starts ticking. False if no worker could be started. */
  start(): boolean;
  stop(): void;
}

type WorkerLike = { onmessage: ((ev: MessageEvent) => unknown) | null; terminate(): void };

function inlineWorker(everyMs: number): WorkerLike {
  const source = `setInterval(function () { postMessage(0); }, ${Math.max(10, Math.floor(everyMs))});`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createBackgroundTicker(
  onTick: () => void,
  everyMs: number,
  makeWorker: (everyMs: number) => WorkerLike = inlineWorker,
): BackgroundTicker {
  let worker: WorkerLike | null = null;
  return {
    start() {
      if (worker) return true;
      try {
        worker = makeWorker(everyMs);
      } catch {
        worker = null;
        return false;
      }
      worker.onmessage = () => onTick();
      return true;
    },
    stop() {
      if (!worker) return;
      worker.onmessage = null;
      worker.terminate();
      worker = null;
    },
  };
}
