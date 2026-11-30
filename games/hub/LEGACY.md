# Legacy HTML hub

This folder and `games/index.html` are **not** what Hosting serves as `/`.

The live picker is Phaser `GamePickerScene` from root `index.html` → `src/main.ts`,
with games listed in `src/games/registry.ts`.

Keep these files only while older hub/header tests still read them. Do not add
new games here — add them to `GAME_REGISTRY` and `src/games/<id>/`.
