import { afterEach, describe, expect, it, vi } from 'vitest';
import { logMatchMetric } from './matchMetrics';

describe('logMatchMetric', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes a structured [KANE] mp line', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    logMatchMetric('stall', { tick: 12, mode: 'webrtc', code: 'ABCD' });
    expect(info).toHaveBeenCalledWith('[KANE] mp stall tick=12 mode=webrtc code=ABCD');
  });

  it('omits undefined fields and prints null', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    logMatchMetric('rtt', { ms: 40, extra: undefined, rttMs: null });
    expect(info).toHaveBeenCalledWith('[KANE] mp rtt ms=40 rttMs=null');
  });
});
