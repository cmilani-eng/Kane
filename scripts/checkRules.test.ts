import { describe, expect, it } from 'vitest';
import rulesJson from '../database.rules.json';
import { liveRulesProblem, rulesStamp } from './checkRules.mjs';

const stamp = rulesStamp(rulesJson);

describe('database.rules.json', () => {
  it('carries the stamp of its own contents', () => {
    expect(
      Object.keys(rulesJson.rules.rulesStamp),
      `The rules changed, so their stamp must too. In database.rules.json, set the key under "rulesStamp" to "${stamp}".`,
    ).toEqual([stamp]);
  });

  it('gets another stamp when any rule changes', () => {
    const changed = structuredClone(rulesJson);
    changed.rules.scoreboard.visitors['.write'] = 'false';
    expect(rulesStamp(changed)).not.toBe(stamp);
  });
});

describe('liveRulesProblem', () => {
  /** A database that answers 200 for the paths it opens and refuses the rest, as Firebase does. */
  const check = (opens: (path: string) => boolean, refusal = 401) =>
    liveRulesProblem('https://example.test', rulesJson, (async (url: URL) =>
      new Response('null', { status: opens(url.pathname) ? 200 : refusal })) as typeof fetch);

  it('is happy when these rules are live', async () => {
    expect(await check((path) => path === `/rulesStamp/${stamp}.json`)).toBeNull();
  });

  it('warns when other rules are live, and says what to run', async () => {
    expect(await check((path) => path === '/rulesStamp/0123456789abcdef.json')).toMatch(/out of date.*npm run rules:deploy/);
  });

  it('does not mistake an open database for an up-to-date one', async () => {
    expect(await check(() => true)).toMatch(/lets anyone read/);
  });

  it('does not call the rules out of date when it could not ask', async () => {
    expect(await check(() => false, 503)).toBe('Could not check the live database rules: HTTP 503');
    const offline = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    expect(await liveRulesProblem('https://example.test', rulesJson, offline)).toBe('Could not check the live database rules: offline');
  });
});
