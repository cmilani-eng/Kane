// Warns when the live Realtime Database rules are not the ones in database.rules.json. It only
// reads, and needs no sign-in: the rules open one path, always empty, that is named after a stamp
// of the rules themselves. So that path answers only while these exact rules are live.
//
//   npm run check:rules

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The stamp these rules must carry: a hash of everything in them except the stamp. */
export function rulesStamp(rulesJson) {
  const rules = { ...rulesJson.rules, rulesStamp: undefined };
  return createHash('sha256').update(JSON.stringify(rules)).digest('hex').slice(0, 16);
}

/** What is wrong with the live rules, or null when they match. */
export async function liveRulesProblem(databaseUrl, rulesJson, fetchImpl = fetch) {
  const statusOf = async (stamp) =>
    (await fetchImpl(new URL(`/rulesStamp/${stamp}.json`, databaseUrl), { signal: AbortSignal.timeout(20_000) })).status;
  try {
    // A database that lets anyone read anything would also answer for the right stamp.
    const other = await statusOf('not-a-stamp');
    if (other === 200) return 'The live database lets anyone read it. Publish the rules now: npm run rules:deploy';
    const ours = await statusOf(rulesStamp(rulesJson));
    if (ours === 200) return null;
    if (ours === 401) return 'The live database rules are out of date. From an up-to-date dev, run: npm run rules:deploy';
    return `Could not check the live database rules: HTTP ${ours}`;
  } catch (error) {
    return `Could not check the live database rules: ${error.message}`;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rulesJson = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));
  const problem = await liveRulesProblem(process.argv[2], rulesJson);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  console.log('The live database rules are up to date.');
}
