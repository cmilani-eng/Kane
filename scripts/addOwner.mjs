// Makes an account the site's owner: it gets the Admin panel and the crowned avatar. The Player ID
// is at the bottom of Profile on the site. Needs the Firebase login that rules:deploy uses.
//
//   npm run owner:add -- <Player ID>

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Anything else would write to another path: an empty id would replace the whole owner list. */
export const isPlayerId = (id) => /^[A-Za-z0-9]{28}$/.test(id ?? '');

function firebase(args, stdout) {
  const cli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
  const run = spawnSync(process.execPath, [cli, ...args], { stdio: ['inherit', stdout, 'inherit'], encoding: 'utf8' });
  if (run.status !== 0) {
    console.error('\nThat did not work: see the message above. If it is about logging in, run: npx firebase login');
    process.exit(1);
  }
  return run.stdout;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const id = process.argv[2];
  if (!isPlayerId(id)) {
    console.error('Give the Player ID from the bottom of your profile (28 letters and digits):\n  npm run owner:add -- <Player ID>');
    process.exit(1);
  }
  const path = `/movieOwners/${id}`;
  firebase(['database:set', path, '--data', 'true', '--force'], 'inherit');
  if (firebase(['database:get', path], 'pipe').trim() !== 'true') {
    console.error(`\nThe database does not show ${path} as true. Nothing else was changed.`);
    process.exit(1);
  }
  console.log(`\nDone: ${id} is now an owner. Reload kane.games and look for the Admin button.`);
}
