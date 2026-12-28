/**
 * Browser smoke: open games via ?game=, then return to the Phaser picker. Then force the two
 * failures that used to strand players: a game that throws, and a game file a deploy removed.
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

/** Opens a game exactly as a press on its card does. */
async function openFromPicker(gameId) {
  await waitForAnyScene(['GamePicker']);
  await page.evaluate((id) => {
    const picker = globalThis.__KANE_GAME.scene.getScene('GamePicker');
    picker.open(picker.cards.find((card) => card.game.id === id));
  }, gameId);
}

function check(ok, message) {
  if (!ok) throw new Error(`smokePicker: ${message}`);
}

/** A game that throws must show the crash screen, whose button leads to a picker that works. */
async function crashShowsAWayBack() {
  const crashScreen = page.getByRole('alertdialog');
  const leave = async (injected) => {
    await crashScreen.waitFor({ timeout: 5_000 });
    check(errors.some((e) => e.includes(injected)), `"${injected}" was hidden from error reporting`);
    await page.keyboard.press('Enter'); // its button has focus, and no game key capture may block it
    await crashScreen.waitFor({ state: 'detached', timeout: 15_000 });
    await waitForAnyScene(['GamePicker']);
  };

  // An error outside the frame loop does not stop the game, so it must not end it either.
  await page.goto(`${base}/?game=blob-evolution`, { waitUntil: 'domcontentloaded' });
  await waitForAnyScene(['BlobEvolution']);
  await page.evaluate(() => void setTimeout(() => { throw new Error('smoke: harmless'); }));
  await page.waitForTimeout(500);
  check(!(await crashScreen.isVisible()), 'a harmless error opened the crash screen');

  await page.evaluate(() => {
    globalThis.__KANE_GAME.scene.getScene('BlobEvolution').sys.sceneUpdate = () => {
      throw new Error('smoke: update crash');
    };
  });
  await leave('smoke: update crash');

  // First open: Skate Rush preloads a picture, so Phaser calls create() outside the frame loop.
  await page.evaluate(() => {
    const manager = globalThis.__KANE_GAME.scene;
    const add = manager.add;
    manager.add = function (...args) {
      const scene = add.apply(this, args);
      scene.create = () => {
        throw new Error('smoke: create crash');
      };
      return scene;
    };
  });
  await openFromPicker('skate-rush');
  await leave('smoke: create crash');

  console.log('smokePicker: ok — a crash in update() or create() leads back to the picker');
}

/** A tab opened before a deploy asks for game files that are gone; one reload must fix it. */
async function missingGameFileRecovers() {
  let pageLoads = 0;
  let missing = () => false;
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.isNavigationRequest()) pageLoads += 1;
    return missing(request.url()) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const isScript = (url) => /\/assets\/.*\.js$/.test(url);
  const showsLoadError = () =>
    page.waitForFunction(
      () =>
        globalThis.__KANE_GAME?.scene
          ?.getScene('GamePicker')
          ?.children?.list?.some((item) => item.text?.startsWith('Failed to load game')),
      null,
      { timeout: 20_000 },
    );

  // The new page load gets the new files.
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await waitForAnyScene(['GamePicker']);
  pageLoads = 0;
  missing = (url) => pageLoads === 0 && isScript(url);
  await openFromPicker('skate-rush');
  await waitForAnyScene(['SkateRush'], 20_000);
  check(pageLoads === 1, `a stale tab reloaded ${pageLoads} times instead of once`);

  // The file is missing for good: say so after one reload, never loop.
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await waitForAnyScene(['GamePicker']);
  const gone = new Set();
  pageLoads = 0;
  missing = (url) => {
    if (pageLoads === 0 && isScript(url)) gone.add(url);
    return gone.has(url);
  };
  await openFromPicker('skate-rush');
  await showsLoadError();
  await page.waitForTimeout(1_500);
  check(pageLoads === 1, `a missing file caused ${pageLoads} reloads instead of one`);

  // Offline: reloading would swap the picker for the browser's error page.
  missing = () => false;
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await waitForAnyScene(['GamePicker']);
  pageLoads = 0;
  await page.context().setOffline(true);
  await openFromPicker('skate-rush');
  await showsLoadError();
  check(pageLoads === 0, 'the picker reloaded while offline');
  await page.context().setOffline(false);

  console.log('smokePicker: ok — a missing game file reloads once, and never loops or reloads offline');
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

  await crashShowsAWayBack();
  await missingGameFileRecovers();
} finally {
  await browser.close();
}
