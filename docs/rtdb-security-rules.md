# RTDB security rules — draft assumptions

Source of truth: [`database.rules.json`](../database.rules.json) (wired from `firebase.json` → `database.rules`).

**Deny-by-default:** root `.read` / `.write` are `false`. Every path below must opt in.

Single-player vs AI stays local. Friend lobby + Kane PvP talk to RTDB when Firebase is configured (`flags.multiplayerLobby`). The site scoreboard also uses RTDB (unsigned, increment-only — see [scoreboard.md](./scoreboard.md)). These rules are the contract for that live traffic and for emulator tests.

## Paths

| Path | Intent |
|------|--------|
| `movieBoard/$id` | Movie Animator's shared board ([movie-board.md](movie-board.md)): any signed-in user, a guest included, may add one packed movie in their own name; nobody may change one; only its poster or an owner may remove it; a banned account may not add; lists are the newest 24, single posts by id |
| `movieReports/$id/$uid` | A signed-in user's report of a movie on that board: their own entry only, `true` only, for a movie that exists; not readable by clients |
| `movieOwners/$uid` | The site owner's accounts, written only in the Firebase console; each signed-in user may read only their own entry |
| `movieShelf/$shelf/$id` | The owner's two lists of posts (`forYou`, `owner`): any signed-in user may read; only an owner may write, `true` only, for a movie that exists |
| `movieBanned/$uid` | Accounts the owner banned from posting to the board: only an owner may write; not readable by clients |
| `lobbies/$code` | Friend lobby create/join (`hostUid` must be `auth.uid` on create; guest may only seat themselves as `full`; host alone closes) |
| `matches/$matchId` | Lockstep over RTDB or WebRTC: `cmd`/`ready`/`hash` (RTDB fallback), `presence`, setup/guestSpecies, and `signal` (WebRTC SDP/ICE/transport) |
| `stats/summaries/$id` | Per-match summary write by owner (mirrors local `#/admin` payloads) |
| `stats/daily/$day` | Daily rollup — **client read OK, client write denied** (Function/Admin SDK later) |
| `moderation/events/$id` | Admin moderation log — **client write denied** |
| `profiles/$uid` | Own profile only (display name, age-gate flag) |
| `players`, `friendCodes`, `friends`, `online`, `invites`, `bans`, `freeFighters`, `ideas`, `matches/$code/walk` | Profiles, friends, who is online, bans, free Fighter Heroes fighters and suggestions ([players.md](players.md)): own entries only; friends read who is online and may invite each other to a game; bans and suggestions are for the accounts in `movieOwners` to read |
| `rulesStamp/<stamp>` | Always empty: **anyone may read**, nobody may write. It answers only while the rules in git are the live ones ([scoreboard.md](./scoreboard.md#when-the-live-rules-are-out-of-date)) |
| `scoreboard` | Site totals: **anyone may read**; without sign-in a counter may only go up by one and a Skate Rush top score may only rise, up to a limit. Numbers only ([scoreboard.md](./scoreboard.md)) |

## Assumptions

1. **Firebase Auth** is required for any non-denied path (`auth != null`), with two deliberate exceptions: `scoreboard`, so that no visitor needs an account to be counted, and the empty `rulesStamp`. `rulesGuard.test.ts` lists their public grants exactly. Anonymous Auth is enough for lobby spikes.
2. **Age positioning (13+)** is a product/legal framing concern, not an in-game gate. RTDB cannot prove age; `profiles.ageGateOk` remains a mirror flag only.
3. **Lobby codes** are `A–Z0–9`, length 4–8 (matches local stub generator). Optional `protocol` must be `1` when present; guest join must preserve it.
4. **Command writes** are per-uid under `matches/$id/cmd/$uid/$tick` — players cannot forge another uid’s commands. Empty ticks are not written; see `ready`.
5. **Ready frontier** is per-uid under `matches/$id/ready/$uid` as `{ t, c, s }` (`t` monotonic whole number; `c` = ticks with command payloads; `s` = a 6-character stamp of the match session). Ticks ≤ `t` not listed in `c` are empty. A lobby code is re-used for rematches, so each player removes their own frontier before the first write of a match, and readers ignore any value with another stamp. Command payloads (`{ s, c }` as a JSON string) and hashes (`hash:stamp`) carry the same stamp.
6. **Desync hashes** follow the same per-uid write rule under `matches/$id/hash/$uid/$tick`.
7. **WebRTC signal** under `matches/$id/signal`: host writes `sessionId` / `offer` / `transport` / `delayTicks` (4–12); guest writes `answer`; each uid writes own `ice` and `dcOpen`. Command traffic prefers a data channel when `transport` is `webrtc`. `delayTicks` is the host-agreed adaptive lockstep delay from measured RTT.
8. **Daily rollups** are produced by a trusted writer (Cloud Function / Admin SDK). Rules keep `.write: false` on `stats/daily` for clients so `#/admin` rollup stubs stay local until Functions deploy.
9. **Moderation** events are Admin-SDK-only writes; clients may read their own authored events later if needed.
10. **Ads** remain off (`adsEnabled=false`) — unrelated to RTDB, listed so soft-launch posture stays consistent.
11. **Emulator testing:** `firebase emulators:start` + the rules unit tests (`npm run test:rules`) before any prod deploy.

## Out of scope (this draft)

- Firestore rules (see `firestore.rules`)
- The game's own `#/admin` allowlist (still a local stub); the site's owner is `movieOwners/<uid>`
- Rate limits / App Check on public scoreboard writes

## How to validate

`npm run test:rules` runs [`rules-tests/database.rules.test.ts`](../rules-tests/database.rules.test.ts) against the Database emulator (needs Java 21; CI runs it on every pull request). What is actually deployed to the project is checked by hand: see [security-verification.md](./security-verification.md).

To exercise the rules from the app instead:

```bash
# With firebase-tools + emulators
firebase emulators:start --only database,auth
# Then exercise lobby create/join + command append against Auth users.
```
