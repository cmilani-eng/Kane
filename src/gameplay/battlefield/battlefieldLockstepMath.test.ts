import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// Browsers may round these differently, which makes a two-player match drift apart.
const INEXACT = /Math\.(?:hypot|sin|cos|tan|asin|acos|atan2?|exp|log\w*|pow|cbrt)\(/;
const HUD_ONLY = ['attackDirection.ts'];

it('keeps browser-dependent maths out of the battlefield simulation', () => {
  const sim = readdirSync(import.meta.dirname)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !HUD_ONLY.includes(f))
    .map((f) => resolve(import.meta.dirname, f));
  const offenders = [resolve(import.meta.dirname, '../math.ts'), ...sim].filter((f) => INEXACT.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);
});
