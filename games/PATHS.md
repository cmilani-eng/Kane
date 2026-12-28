# Path contract

The live site is a **single Phaser engine**: root `index.html` → `src/main.ts` →
`GamePickerScene`, with games listed in `src/games/registry.ts` (`GAME_REGISTRY`).
Short paths such as `/kane/` are Hosting **redirects** to `/?game=<id>`
(`firebase.json`), kept in sync by `games/hostingRoutes.test.ts`.

`games/games.json` and the HTML hub under `games/hub/` / `games/index.html` are
**legacy**. Prefer `GAME_REGISTRY` for product work. Do not add games only to
`games.json`.

Kane match code stays in `src/`. Gameplay still does not import presentation.

## URLs

| URL | What it serves |
|-----|----------------|
| `/` | Phaser game picker (`index.html` → `src/main.ts`). Hash `#admin` / `#/admin` is forwarded to `/?game=kane` with the same hash. |
| `/?game=<id>` | Auto-starts that game once per page load (`pickerAutoStart`). |
| `/kane/`, `/blob-evolution/`, `/skate-rush/`, … | Hosting 302 → `/?game=<id>`. Work on Firebase Hosting; local Vite serves no such redirects unless added. |
| Installed app | `public/manifest.webmanifest`: `id` `/`, `scope` `./`, `start_url` `./?game=kane`. |
| `/privacy`, `/terms` | Legal stubs (`games/privacy.html`, `games/terms.html`). |

Hosting has no catch-all rewrite, so an unknown path or missing file returns a real 404 instead of the picker.

## Folders

| Folder | Owns |
|--------|------|
| `src/` | Shared engine, picker, and every live game (`src/games/<id>/`). |
| `src/games/registry.ts` | **Canonical** game list for the picker, scoreboard, and redirects tests. |
| `games/games.json` | Legacy Kane/Blob snapshot for hub/header tests only — **not** the product catalogue; do not extend. Sync those two statuses with `GAME_REGISTRY` if you must touch it. |
| `games/blob-evolution/main.js` | **LEGACY** Three.js page — not in the Vite build. Live Blob is `src/games/blob-evolution/`. |
| `games/hub/`, `games/index.html` | Legacy HTML hub — not what Hosting serves as `/`. See `games/hub/LEGACY.md`. |
| `public/` | Shared icons, covers, and the manifest. |
| `dist/` | Build output at the repo root. |

Vite's project root is the **repo root**. Inputs: `index.html`, `games/privacy.html`, `games/terms.html`.

## Adding a game

1. Add `src/games/<id>/` with a Phaser scene and an `index.ts` that exports `registerScenes(game)`.
2. Add the game to `src/games/registry.ts` (`GAME_REGISTRY`): scene, card colours, and the translation keys for its title, tagline and blurb, which go in `src/i18n/messages.ts` in all three languages. The type check and unit tests fail if one is missing.
3. Add Hosting redirects in `firebase.json` for `/<id>` and `/<id>/` → `/?game=<id>`.
4. Cover art under `public/covers/`.
5. Scoreboard: `SCORES` in `src/scoreboard/scoreboardRules.ts` and the game list in `database.rules.json`. Unit tests fail if either misses a game, and print the new `rulesStamp`. After the merge, publish the rules with `npm run rules:deploy`, or the live site refuses the new game's plays. A red **Live database rules** job on the deploy means this is still to do.

The browser smoke test (`npm run test:smoke`) opens every registry game, so it needs no change.

Scenes are registered lazily on first open — do not add them to `src/main.ts`.
