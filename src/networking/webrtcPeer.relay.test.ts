import { describe, expect, it } from 'vitest';
import { pairUsesRelay } from './webrtcPeer';

const candidates = [
  { id: 'L-host', type: 'local-candidate', candidateType: 'host' },
  { id: 'L-relay', type: 'local-candidate', candidateType: 'relay' },
  { id: 'R-srflx', type: 'remote-candidate', candidateType: 'srflx' },
  { id: 'R-relay', type: 'remote-candidate', candidateType: 'relay' },
];
const pair = (id: string, local: string, remote: string, extra = {}) => ({
  id,
  type: 'candidate-pair',
  localCandidateId: local,
  remoteCandidateId: remote,
  ...extra,
});

describe('pairUsesRelay', () => {
  it('reads the pair the transport names, whichever side relays', () => {
    const pairs = [pair('direct', 'L-host', 'R-srflx'), pair('mine', 'L-relay', 'R-srflx'), pair('theirs', 'L-host', 'R-relay')];
    const withSelected = (id: string) => [...candidates, ...pairs, { id: 'T', type: 'transport', selectedCandidatePairId: id }];
    expect(pairUsesRelay(withSelected('direct'))).toBe(false);
    expect(pairUsesRelay(withSelected('mine'))).toBe(true);
    expect(pairUsesRelay(withSelected('theirs'))).toBe(true);
  });

  it('falls back to the selected or nominated pair when no transport names one', () => {
    const unused = pair('unused', 'L-relay', 'R-relay', { state: 'failed', nominated: true });
    expect(pairUsesRelay([...candidates, unused, pair('p', 'L-host', 'R-srflx', { selected: true })])).toBe(false);
    expect(pairUsesRelay([...candidates, unused, pair('p', 'L-relay', 'R-srflx', { nominated: true, state: 'succeeded' })])).toBe(true);
  });

  it('is false when no pair is in use', () => {
    expect(pairUsesRelay([])).toBe(false);
    expect(pairUsesRelay(candidates)).toBe(false);
  });
});
