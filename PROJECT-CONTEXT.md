# Kane

## Name and purpose
Kane is a fantasy real-time strategy game (KANE — BUILD. COMMAND. CONQUER.). Local-first single-player skirmish for desktop and phone.

The repo hosts more than one game. The live site is a single Phaser engine: root `/` opens `GamePickerScene`, games are listed in `src/games/registry.ts` (`GAME_REGISTRY`), and short paths such as `/kane/` are Hosting redirects to `/?game=<id>`. See `games/PATHS.md`. Kane match code stays in `src/`. Player profiles, friends, bans, the suggestion box and the owner's admin sheet are in `src/social/`; see `docs/players.md`.

## Tech stack
TypeScript, Phaser 4, Vite, Vitest, ESLint. Firebase Auth, Firestore, and Hosting are opt-in. Ads are off.

## Current phase
Soft-launch readiness: battlefield, economy, tutorial, menu, pause, end screen, local stats, cosmetics, and friend lobby. Experimental live multiplayer (RTDB lobby + Kane lockstep) is on when Firebase is configured; treat it as soft-launch and keep RTDB rules published in sync with `database.rules.json`. Shell copy (boot, menu, pause, end, volume, and the DOM command bar), the login dialog, the friend lobby, the stats panel, the admin tools inside that panel, the cosmetics panel, the account panel, the menu account chip, unit and building names on the selection panel and match status, the game picker chrome, the privacy and terms pages, Blob Evolution's menus and match text, the in-match HUD, and the tutorial coach are localized. Source locale is en-GB. Also shipped: pt-BR and es (neutral Spanish). The soft-launch status strip stays English. Picker card titles and taglines use `hub.*.title` / `hub.*.tagline` (Kane brand strings stay English). SATs Quest in-game UI stays British English by design (`satsCopy.ts`); only the picker blurb is translated.

## Key constraints
Gameplay does not import presentation. The brand name and the English tagline stay fixed. Touch targets are about 48px, set in system-ui. Kane and Blob are framed 13+ with no in-game age gate. Horror Hub (`src/games/horror-hub/`) shows an age on each of its four stories (6+, 8+, 10+, 10+) and asks the player to confirm it before starting; the answer is trusted and never stored, and nothing in the game shows blood or injury. SATs Quest (`src/games/sats-quest/`, KS2 SATs practice) is for 10 to 11-year-olds who sign in with their own login and no adult gate, by the owner's decision; see `docs/sats-game-plan.md` for the data minimisation and the recommended UK GDPR / Children's Code review. Ads stay disabled. Privacy and Terms are placeholders. A missing translation falls back to en-GB for the player. Each game page needs a no-cache header at its bare, slashed and `index.html` URLs, because a cached page can point at hashed bundles a later deploy removed; `games/registry.test.ts` checks this. Hosting has no rewrites, so a missing file returns a real 404 instead of the picker's HTML; the same test and the post-deploy header check cover that. The locale is stored on the device and applies immediately on the menu and pause.

## Done
On a tablet or computer screen the player can boot to the menu, finish a single-player match, rematch, and return. On a phone-sized screen (shorter side under 600 CSS px) the menu shows a message that Kane needs a bigger screen, and Play does not start a match. Volume and match prefs persist. Stats and cosmetics show. Privacy and Terms open. The build has no ads and, apart from Horror Hub's age check, no age-gate screen. The player can switch among en-GB, pt-BR, and es from the menu or pause, and that choice persists.
