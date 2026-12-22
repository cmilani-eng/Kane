/**
 * Browser smoke: open games via ?game=, then return to the Phaser picker.
 * Uses system Chrome + playwright-core (no Playwright browser download).
 *
 * Usage: SMOKE_BASE=http://127.0.0.1:4173 node scripts/smokePicker.mjs
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = (process.env.SMOKE_BASE ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const chromePath =
  process.env.CHROME_PATH ??
  ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
    (p) => existsSync(p),
  );

if (!chromePath) {
  console.error('smokePicker: no Chrome/Chromium found (set CHROME_PATH)');
  process.exit(1);
}

/**
 * Landing-scene checks. KaneBoot hands off to KaneMenu immediately; Kane also
 * hops into a short SP battlefield then back to the picker.
 */
const PATHS = [
  { game: 'chess-masters', scenes: ['ChessMasters'] },
  { game: 'blob-evolution', scenes: ['BlobEvolution'] },
  { game: 'movie-animator', scenes: ['MovieAnimator'] },
  { game: 'skate-rush', scenes: ['SkateRush'] },
  { game: 'ragdoll-physics', scenes: ['RagdollPhysics'] },
  { game: 'zombie-run', scenes: ['ZombieRun'] },
  { game: 'on-the-run', scenes: ['OnTheRun'] },
  { game: 'sats-quest', scenes: ['SatsQuest'] },
  { game: 'kane', scenes: ['KaneBoot', 'KaneMenu'], kaneBattlefieldHop: true },
];

const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

async function waitForAnyScene(sceneKeys, timeout = 45_000) {
  await page.waitForFunction(
    (keys) => {
      const g = globalThis.__KANE_GAME;
      return keys.some((key) => Boolean(g?.scene?.isActive?.(key)));
    },
    sceneKeys,
    { timeout },
  );
}

try {
  for (const { game, scenes, kaneBattlefieldHop } of PATHS) {
    await page.goto(`${base}/?game=${game}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await waitForAnyScene(scenes);

    if (kaneBattlefieldHop) {
      // Short SP path: menu → battlefield create → picker (no full match).
      await page.waitForFunction(
        () => Boolean(globalThis.__KANE_GAME?.scene?.isActive?.('KaneMenu')),
        { timeout: 20_000 },
      );
      await page.evaluate(() => {
        const g = globalThis.__KANE_GAME;
        g.scene.start('KaneBattlefield', {
          species: 'brutes',
          difficulty: 'easy',
          mapId: 'crossing',
        });
      });
      await waitForAnyScene(['KaneBattlefield'], 45_000);
    }

    await page.evaluate(() => {
      const g = globalThis.__KANE_GAME;
      g.scene.start('GamePicker');
    });

    await waitForAnyScene(['GamePicker'], 15_000);

    console.log(
      kaneBattlefieldHop
        ? `smokePicker: ok — ${game} → KaneMenu → KaneBattlefield → GamePicker`
        : `smokePicker: ok — ${game} → GamePicker`,
    );
  }

  if (errors.length) {
    console.error('smokePicker: page errors', errors);
    process.exit(1);
  }

  console.log(`smokePicker: ok — ${PATHS.map((p) => p.game).join(', ')}`);
} finally {
  await browser.close();
}
