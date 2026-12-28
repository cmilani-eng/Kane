import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Static checks on the rule files in the repo. They cannot prove what is deployed
// (docs/security-verification.md covers that) or what a rule allows (the emulator
// tests in rules-tests/ cover that), but they catch the common ways a database ends up
// open: a test-mode rule, an unconditional grant, or a missing deny-by-default.

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

const REQUIRES_SIGN_IN = /signedIn\(|isSelf\(|request\.auth/;

describe('firestore.rules', () => {
  const code = read('firestore.rules')
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .join('\n');
  const allows = (code.match(/allow\s[^;]*;/g) ?? []).map((rule) => rule.replace(/\s+/g, ' '));

  it('has rules to check', () => {
    expect(code).toContain("rules_version = '2'");
    expect(allows.length).toBeGreaterThan(0);
  });

  it('has no unconditional grant and no expiring test-mode rule', () => {
    expect(code).not.toMatch(/if\s+true\s*;/);
    expect(code).not.toMatch(/request\.time\s*[<>]/);
  });

  it.each(allows.map((rule) => [rule] as const))('%s has a condition', (rule) => {
    expect(rule).toMatch(/:\s*if\s+\S/);
  });

  it.each(allows.map((rule) => [rule] as const))('%s is false or needs sign-in', (rule) => {
    const condition = rule.replace(/^[^:]*:\s*if\s+/, '').replace(/;$/, '').trim();
    expect(condition === 'false' || REQUIRES_SIGN_IN.test(condition)).toBe(true);
  });

  it('ends with a deny-by-default catch-all', () => {
    const catchAll = code.indexOf('match /{document=**}');
    expect(catchAll).toBeGreaterThan(-1);
    expect(code.lastIndexOf('match ')).toBe(catchAll);
    expect(code.slice(catchAll)).toMatch(/allow read, write: if false;/);
  });
});

describe('database.rules.json', () => {
  const rules = JSON.parse(read('database.rules.json')).rules as Record<string, unknown>;

  /** Every `.read` / `.write` grant in the tree with its path. */
  function grants(node: unknown, path: string): Array<{ path: string; key: string; value: unknown }> {
    if (typeof node !== 'object' || node === null) return [];
    return Object.entries(node).flatMap(([key, value]) =>
      key === '.read' || key === '.write' ? [{ path, key, value }] : grants(value, `${path}/${key}`),
    );
  }
  const all = grants(rules, '');

  it('has rules to check', () => {
    expect(all.length).toBeGreaterThan(0);
  });

  it('denies read and write at the root', () => {
    expect(rules['.read']).toBe(false);
    expect(rules['.write']).toBe(false);
  });

  // The main deliberate exception: the site scoreboard (docs/scoreboard.md). It holds totals
  // only, anyone may read them, and no visitor needs a sign-in account just to be counted.
  // The other is the stamp scripts/checkRules.mjs asks for: nobody can write there, so it is empty.
  // Each grant is listed with its exact value, so a wider one fails here. What a write may
  // change is limited by `.validate`, which rules-tests/scoreboard.rules.test.ts exercises.
  const PUBLIC_GRANTS: Record<string, unknown> = {
    [`/rulesStamp/${Object.keys(rules.rulesStamp as object)[0]} .read`]: true,
    '/scoreboard .read': true,
    '/scoreboard/visitors .write': 'newData.exists()',
    '/scoreboard/plays/$game .write': 'newData.exists()',
    '/scoreboard/best/skate-rush/$level .write': 'newData.exists()',
    '/scoreboard/record/$game/$board/$outcome .write': 'newData.exists()',
  };
  const label = (g: { path: string; key: string }) => `${g.path} ${g.key}`;
  const guarded = all.filter((g) => !(label(g) in PUBLIC_GRANTS));

  it.each(guarded.map((g) => [label(g), g] as const))('%s is false or needs sign-in', (_label, g) => {
    expect(g.value === false || (typeof g.value === 'string' && /\bauth\b/.test(g.value))).toBe(true);
  });

  it('has exactly the listed public grants, with exactly the listed values', () => {
    const open = all.filter((g) => label(g) in PUBLIC_GRANTS).map((g) => [label(g), g.value]);
    expect(Object.fromEntries(open)).toEqual(PUBLIC_GRANTS);
  });

  /** The rules node at a path such as `/scoreboard/visitors`. */
  const nodeAt = (path: string) =>
    path
      .split('/')
      .filter(Boolean)
      .reduce<Record<string, unknown>>((node, key) => node[key] as Record<string, unknown>, rules);

  it.each(Object.keys(PUBLIC_GRANTS).filter((grant) => grant.endsWith('.write')))(
    '%s only lets a bounded number through',
    (grant) => {
      const node = nodeAt(grant.split(' ')[0]!);
      expect(node['.validate']).toMatch(/newData\.isNumber\(\)/);
      expect(node['.validate']).toMatch(/newData\.getPriority\(\) === null/);
      // Nothing may be stored underneath the number: no text, no extra keys.
      expect(node.$child).toEqual({ '.validate': false });
    },
  );
});
