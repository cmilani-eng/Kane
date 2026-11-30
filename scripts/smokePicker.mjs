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
 * Representative matrix: live + experimental, including bigScreenOnly Kane.
 * `scenes` lists acceptable landing scenes (KaneBoot hands off to KaneMenu immediately).
 */
const PATHS = [
  { game: 'chess-masters', scenes: ['ChessMasters'] },
  { game: 'blob-evolution', scenes: ['BlobEvolution'] },
  { game: 'movie-animator', scenes: ['MovieAnimator'] },
  { game: 'kane', scenes: ['KaneBoot', 'KaneMenu'] },
];

const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

try {
  for (const { game, scenes } of PATHS) {
    await page.goto(`${base}/?game=${game}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });

    await page.waitForFunction(
      (sceneKeys) => {
        const g = globalThis.__KANE_GAME;
        return sceneKeys.some((key) => Boolean(g?.scene?.isActive?.(key)));
      },
      scenes,
      { timeout: 45_000 },
    );

    await page.evaluate(() => {
      const g = globalThis.__KANE_GAME;
      g.scene.start('GamePicker');
    });

    await page.waitForFunction(
      () => {
        const g = globalThis.__KANE_GAME;
        return Boolean(g?.scene?.isActive?.('GamePicker'));
      },
      { timeout: 15_000 },
    );

    console.log(`smokePicker: ok — ${game} → GamePicker`);
  }

  if (errors.length) {
    console.error('smokePicker: page errors', errors);
    process.exit(1);
  }

  console.log(`smokePicker: ok — ${PATHS.map((p) => p.game).join(', ')}`);
} finally {
  await browser.close();
}
