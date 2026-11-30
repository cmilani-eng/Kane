/**
 * Browser smoke: open a game via ?game=, then return to the Phaser picker.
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

const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const page = await browser.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

try {
  await page.goto(`${base}/?game=chess-masters`, { waitUntil: 'domcontentloaded', timeout: 30_000 });

  await page.waitForFunction(
    () => {
      const g = globalThis.__KANE_GAME;
      return Boolean(g?.scene?.isActive?.('ChessMasters'));
    },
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

  if (errors.length) {
    console.error('smokePicker: page errors', errors);
    process.exit(1);
  }

  console.log('smokePicker: ok — chess-masters → GamePicker');
} finally {
  await browser.close();
}
