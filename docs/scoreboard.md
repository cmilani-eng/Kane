# Site scoreboard

The **Scoreboard** button on the game picker shows visitors, games played for each game and top scores, for the whole site. It is **off until the database rules are switched on** (below). Until then the sheet says it is not available yet and shows no numbers.

Code: [`src/scoreboard/`](../src/scoreboard/) (rules, REST adapter, the one entry point every game reports to), [`scoreboardPanel.ts`](../src/presentation/ui/scoreboardPanel.ts) (the sheet), the `scoreboard` block in [`database.rules.json`](../database.rules.json).

## What the words mean

| Word | Meaning |
|------|---------|
| **Visitor** | A browser that has opened the games site (home page or a game link), counted once. Another device, another browser, a private window or cleared site data counts again. People sharing one browser count once. A browser that cannot remember it was counted is not counted. Opening only Privacy or Terms does not count. |
| **Game played** | A round that was started, finished or not. See the table. |
| **Top score** | The best score of a finished run, only for a game that has a score of its own. |

Counting starts when the scoreboard is switched on. Nothing from before is included.

Counted: only the live site (`kane.games`, `kane-rts-game.web.app`, `kane-rts-game.firebaseapp.com`). Local development and preview channels never add to the live totals. Search robots and script-driven browsers are skipped where they identify themselves. **If another custom domain is added, add it to `LIVE_HOSTS` in `scoreboardRules.ts`**, or its visitors are not counted.

| Game | A play is | Top score | Why |
|------|-----------|-----------|-----|
| KANE | A battle that starts, against the computer (any difficulty, Practice too) or two players. A two-player battle counts once: its host reports it. | None | A battle is won or lost. |
| Blob Evolution 3D | A map game or a Speed Chase that starts, including "Play again". | **Wins and losses per Easy / Medium / Hard map, and Speed Chase** | Classic ends as the Angel or eaten; Speed Chase as a finish. |
| Skate Rush 2D | A run that starts. | **One for each level** (Easy, Medium, Hard, Extreme) | The score the game shows. It grows while the skater survives, so levels are not comparable. A run left with "← Games" is not finished and has no score. |
| SATs Quest | A trial, chapter battle or Grand Exam that is begun. Opening a card and choosing "Not now" does not count. | **Not shown, on purpose** | It is practice for 10 and 11 year olds. A public mark invites comparison, stars stop at 3 (a top score would be full at once) and realms and timer settings are not comparable. |
| Chess Masters | A game that starts, against the computer or two players on one device. | None | A game ends in a win, draw or loss. Upgrade points are money for the Workshop. |
| Ragdoll Physics | Going into the lab, once per visit to the game. | None | Free play. Stars grow with time spent. |
| Zombie Run | A wave run that starts. The practice range does not count. | None | The furthest wave and best score are kept on the device. A site-wide top score would need new rules. |
| On the Run | A run that starts, in any of the three getaways. | None | The best score for each getaway is kept on the device. A site-wide top score would need new rules. |
| Horror Hub | A story that starts, and each new try. | None | A story is escaped or not: there is no score. |
| Fighter Heroes | A fight that starts, at any level, including "Fight again". | None | Points buy Zombie, Dragon and Kung-Fu, and grow with every fight. They are kept on the device. |
| Movie Animator | Starting the studio once per visit to the game. | None | Free creation. Posted movies go to the shared board: see [movie-board.md](movie-board.md). |

Measures that could be added later, if the owner wants them (each needs new code and a rules change): fastest KANE victory for each difficulty, fastest Angel on each Blob map, fewest moves to checkmate the Hard computer.

## What is stored

**Online** (Realtime Database `kane-rts-game-default-rtdb`, europe-west1, under `scoreboard/`): whole numbers only.

| Path | Value |
|------|-------|
| `visitors` | one total |
| `plays/<game id>` | one total for each game in `GAME_REGISTRY` (including Movie Animator) |
| `best/skate-rush/<level>` | one top score for each level |
| `record/blob-evolution/<board>/{wins,losses}` | win/loss totals for Easy (`dark`), Medium (`playground`), Hard (`castle`) and `chase` |

No names, free text, accounts, IDs, IP addresses, browser details or times.

**In the browser:** one `localStorage` entry, `kane.scoreboard.visit.v1`, with the value `counted` (`sending` for the moment while the visit is being sent). It holds no ID and is never sent. The scoreboard sets no cookies.

**On the network:** the browser sends a request to Google's Realtime Database when the page opens (until the browser has been counted), when a round starts, when a Skate Rush run ends (one read, and a write only for a new top score) and when someone opens the sheet. They are plain `fetch` requests: no Firebase sign-in, no SDK connection, no cookies and no page address. As with any web request, Google receives the IP address and browser details. The site's code does not store them. The privacy notice needs to say all of this.

**These requests start as soon as the code is live, even while the scoreboard is off.** Until the rules are published they are refused and nothing is stored, in the database or in the browser (the visit note is removed again when the write is refused).

The "counted" note is information kept on the device. UK PECR covers `localStorage` as well as cookies, so whether this note needs consent or an opt-out is a question for the privacy review. This page is not legal advice.

## Options considered

| Option | For | Against | Verdict |
|--------|-----|---------|---------|
| **Public totals in the Realtime Database, tightly limited rules** | No sign-in, no identifiers, no cookies, no server, no code on a paid plan | Numbers can be faked (below). The one exception to "every grant needs sign-in" | **Chosen** |
| The same, behind Anonymous sign-in | Rules could require `auth` | Creates an account and a lasting ID for every visitor, children included. Anyone can create anonymous accounts by script, so it stops little | Not without the owner's say-so |
| A Cloud Function as the only writer | Client writes stay closed. Could cap the overall rate and add plausibility checks | Needs the Blaze (paid) plan and a separate deploy (the workflow publishes Hosting only). A flood costs money. Per-person limits need IP addresses. Still cannot prove a score | Later, if abuse becomes a real problem |
| App Check with reCAPTCHA | Turns away simple scripts | reCAPTCHA collects device signals, which does not suit a children's site without legal review | No |
| Third-party analytics or counter service | Little code | Sends visitors' data to another company | Ruled out |
| `localStorage` only | Nothing online | Counts one browser, not the site | Ruled out |

## How far to trust the numbers

**Not far. They are for fun.** The database address is in the site's script, and these requests need no sign-in, so anyone can send them by hand.

- **Visitors and games played:** each request adds exactly one, but nothing limits how many requests are sent. A short script could add thousands in minutes.
- **Top scores:** one request can set any whole number up to 100,000 for a Skate Rush level. Real play would need close to four hours without a crash to get there. Because a top score only rises, a fake one stays until the owner deletes it. Changing the score inside the running game works too.
- **Allowance:** a flood can use up the database's free allowance, which two-player KANE shares. On a paid plan it could cost money. Watch Realtime Database → Usage.
- **Undercounting:** blockers, being offline or closing the page at once can lose a count. A lost reply can count a visit twice.

**The rules do stop:** lowering or deleting a total, adding more than one at a time, a top score above 100,000 or with a fraction, unknown games or levels, any name or text (also as a child key or a priority), replacing the whole scoreboard, and, as before, every other path without sign-in.

**Soft-launch watch:** treat public writes as intentional and unbounded per request volume. Watch Realtime Database → Usage. Escalate to a Cloud Function writer if abuse shows up; App Check stays deferred pending kids-policy / legal review (table above).

**No server check can prove a score** while the game runs in the player's browser. A Cloud Function could slow a flood. Proving a Skate Rush score would mean sending the run's random seed and every jump, and replaying it on a server: possible, because the game's rules are pure code, but a large piece of work.

## Soft-launch publish checklist

The repository rules already encode the public scoreboard (read totals; increment-only visitors/plays; Skate Rush tops; Blob win/loss records). Each merge to `dev` now publishes them after the site ([below](#when-the-live-rules-are-out-of-date)), replacing the live rules whole, so a rule edited only in the Firebase console is lost at the next merge: put it in `database.rules.json`. Publishing by hand stays possible. **Republish the `scoreboard` block whenever that block changes in git** (new game id under `plays`, new `record/` paths, etc.): Hosting can ship the client first, but live writes stay refused until the rules catch up. [A check warns you](#when-the-live-rules-are-out-of-date) until they do.

Before trusting the sheet on the live site:

1. Privacy stub (`games/privacy.html`) must mention anonymous RTDB scoreboard traffic (it does).
2. Compare live RTDB rules with `database.rules.json` — especially that top-level `.read` / `.write` stay false.
3. Publish with `npm run rules:deploy` from an up-to-date `dev` (CI has already tested the rules), or paste only the `scoreboard` block. The first time, save the live rules first: see B below.
4. Treat totals as fun / soft-launch: they can be inflated; see "How far to trust the numbers".

## Switching it on

Only the owner does this. The deploy workflow publishes Hosting only and never touches rules. Do these first:

1. **Update the privacy notice** with "What is stored" above, if possible before the code is merged: the requests start then, and publishing the rules is what starts the counting.
2. Open the [Firebase console](https://console.firebase.google.com/) → project `kane-rts-game` → **Realtime Database** → **Rules**. **Copy the live rules somewhere safe.** They have not been compared with the repository.
3. Check that the live top-level `".read"` and `".write"` are both `false` (or absent). If either grants more, stop: a grant higher up also applies to the scoreboard, and would let it be deleted.

Then one of these:

- **A. Add only the scoreboard (smallest change, recommended).** In the console editor, paste the whole `"scoreboard": { … }` block from [`database.rules.json`](../database.rules.json) inside `"rules"`, beside the other entries, with a comma after it. Press **Publish**. All other live rules stay as they are.
- **B. Deploy the repository's file.** This **replaces every live Realtime Database rule**, including those for two-player KANE lobbies and matches, profiles and stats. Use it only after comparing step 2's copy with the file. From a checkout of `dev` with the scoreboard merged:

  ```bash
  npx firebase database:get /.settings/rules --pretty -o live-rules-backup.local
  ```

  ```bash
  npm run rules:deploy
  ```

  The first command saves the live rules on your machine (git ignores the file). The second publishes `database.rules.json` and leaves Firestore rules, Hosting and Functions alone. Later changes need only the second.

**Check it worked.** The first command should print `null` (or the totals), and the second should still say `Permission denied`:

```bash
curl -s "https://kane-rts-game-default-rtdb.europe-west1.firebasedatabase.app/scoreboard.json"
```

```bash
curl -s "https://kane-rts-game-default-rtdb.europe-west1.firebasedatabase.app/.json"
```

Then open the live site and the Scoreboard: it should show numbers. No new secret, code change, sign-in method, Cloud Function or paid plan is needed: on 30 November 2026 the live scripts already held the database address above.

**Switch it off:** delete the `scoreboard` block from the live rules and publish. The sheet goes back to "not available yet".

**Correct or reset numbers:** Realtime Database → **Data** → `scoreboard`. Edits in the console are not limited by the rules. Delete a faked top score there.

## Testing

- `npm test`: the pure rules, the REST adapter, the entry point, and that `database.rules.json` lists the same games, levels and score limit as the code.
- `npm run test:rules` (Java 21; CI's `rules` job): [`rules-tests/scoreboard.rules.test.ts`](../rules-tests/scoreboard.rules.test.ts) checks what an unsigned request can and cannot do, and runs the site's own requests against the emulator.
- By hand: point `VITE_FIREBASE_DATABASE_URL` at a database on this machine. The sheet then says **Test data**, and any page may add to it. (Checked with a local stand-in for the REST interface; not yet tried against `npm run emulators`.)

**Adding a game:** give it an entry in `SCORES` (`scoreboardRules.ts`), add its id to the `plays` pattern in `database.rules.json`, call `reportPlay` where a round starts, and **publish the new rules** (`npm run rules:deploy`), or its plays are refused. The tests fail until the first two are done and the stamp below is updated.

## When the live rules are out of date

After each merge to `dev`, once the site is deployed, the deploy workflow's **Publish database rules and check they are live** job publishes `database.rules.json` when the live rules differ from it, then checks that they match. The site is live either way. If the job is red the rules were not published, most likely because the deploy service account may not write database rules: give it the **Firebase Realtime Database Admin** role in Google Cloud IAM and re-run the job, or publish by hand with `npm run rules:deploy`. The job's **Show whether this account may publish the rules** step prints Google's reason; it only tries, so it never publishes or turns the deploy red. To check from your machine:

```bash
npm run check:rules
```

How it works: `rulesStamp` in `database.rules.json` opens one always-empty path named after a hash of the rest of the file, and the check asks the live database for that path. It needs no key and changes nothing. When you change a rule, `npm test` fails and prints the new stamp to put there.

It cannot see an edit made in the Firebase console that leaves the stamp in place. If you paste only the `scoreboard` block there, the check stays red.
