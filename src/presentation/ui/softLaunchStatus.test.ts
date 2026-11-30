import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import {
  softLaunchBlobPathTip,
  softLaunchHubPathTip,
  softLaunchKanePathTip,
  softLaunchStatusStrip,
} from './softLaunchStatus';

describe('softLaunchStatusStrip', () => {
  it('mentions the hub root and canonical Kane + Blob play paths', () => {
    const strip = softLaunchStatusStrip();
    expect(strip).toContain(softLaunchHubPathTip());
    expect(strip).toContain(softLaunchKanePathTip());
    expect(strip).toContain('/?game=kane');
    expect(strip).toContain(softLaunchBlobPathTip());
    expect(strip).toContain('/?game=blob-evolution');
  });

  it('labels the hub soft-launch path tip as Hub · /', () => {
    expect(softLaunchHubPathTip()).toBe(t('soft.hubPathTip', { path: '/' }));
    expect(softLaunchHubPathTip()).toContain('/');
  });

  it('labels the Kane soft-launch play path as a picker deep link', () => {
    expect(softLaunchKanePathTip()).toBe('/?game=kane');
  });

  it('labels the Blob soft-launch play path as a picker deep link', () => {
    expect(softLaunchBlobPathTip()).toBe('/?game=blob-evolution');
  });
});


