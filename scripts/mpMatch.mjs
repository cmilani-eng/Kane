/**
 * Two-browser multiplayer check: one Chrome hosts a friend lobby, a second joins, and
 * both play a match while this script measures how it runs.
 *
 * Needs the Auth and Database emulators and a dev server pointed at them:
 *   .env.local: VITE_FIREBASE_PROJECT_ID=demo-kane-rules
 *               VITE_FIREBASE_DATABASE_URL=http://127.0.0.1:9000?ns=demo-kane-rules
 *               VITE_FIREBASE_USE_EMULATORS=true
 *   npx firebase emulators:start --only auth,database --project demo-kane-rules
 *   npx vite --port 5173
 *   node scripts/mpMatch.mjs
 *
 * Options (environment):
 *   MP_BASE      dev server URL (default http://localhost:5173)
 *   MP_RUN_MS    how long to play (default 20000)
 *   MP_LAG_MS    extra one-way delay on every data channel and websocket send
 *   MP_JITTER_MS random extra delay on top of MP_LAG_MS
 *   MP_NO_WEBRTC `relay` = WebRTC never connects, `none` = the browser has no WebRTC.
 *                Both force the database channel.
 *   MP_DROP_AT   ms into the match at which the guest's direct link is closed
 *   MP_HIDE_AT   ms into the match at which the guest's tab is hidden (no more frames)
 *   MP_LEAVE_AT  ms into the match at which the guest closes the browser; the host should
 *                be given the win about 20 s later
 *   MP_RELOAD_AT ms into the match at which a page is reloaded; it should rejoin
 *   MP_RELOAD_WHO `host` to reload the host's page instead of the guest's
 *   MP_REMATCH   `1` = after the match, both press Rematch and a second match is measured
 *
 * Exits 1 if the match never starts, goes out of sync, or runs slower than 18 ticks a
 * second (15 when MP_DROP_AT is set: the delay agreed for the direct link is tight for
 * the database channel that takes over).
 */
/* global window, document, RTCDataChannel */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = (process.env.MP_BASE ?? 'http://localhost:5173').replace(/\/$/, '');
const runMs = Number(process.env.MP_RUN_MS ?? 20_000);
const lag = Number(process.env.MP_LAG_MS ?? 0);
const jitter = Number(process.env.MP_JITTER_MS ?? 0);
const noWebrtc = process.env.MP_NO_WEBRTC ?? '';
const dropAt = process.env.MP_DROP_AT ? Number(process.env.MP_DROP_AT) : null;
const chromePath =
  process.env.CHROME_PATH ??
  [
    '/opt/pw-browsers/chromium',
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((p) => existsSync(p));

const minRate = dropAt === null ? 18 : 15;

const logs = [];

/** Runs in the page before the game: delays sends in order, and tracks peer connections. */
function installNetworkShim({ lag, jitter, noWebrtc }) {
  const wrap = (proto) => {
    const send = proto.send;
    let last = 0;
    proto.send = function (data) {
      if (!lag && !jitter) return send.call(this, data);
      // A queue per socket keeps the order a real connection would keep.
      const queue = (this.__queue ??= []);
      queue.push(data);
      const at = Math.max(last + 1, performance.now() + lag + Math.random() * jitter);
      last = at;
      setTimeout(() => {
        try {
          send.call(this, queue.shift());
        } catch {
          /* the socket closed while the message waited */
        }
      }, at - performance.now());
    };
  };
  if (window.RTCDataChannel) wrap(RTCDataChannel.prototype);
  wrap(WebSocket.prototype);
  const Native = window.RTCPeerConnection;
  window.__peers = [];
  if (noWebrtc === 'none') {
    delete window.RTCPeerConnection;
  } else if (Native) {
    window.RTCPeerConnection = class extends Native {
      constructor(config) {
        super(noWebrtc === 'relay' ? { ...config, iceTransportPolicy: 'relay' } : config);
        window.__peers.push(this);
      }
    };
  }
}

async function openPlayer(name) {
  const browser = await chromium.launch({
    ...(chromePath ? { executablePath: chromePath } : {}),
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[KANE] mp') || text.includes('[KANE] match') || text.includes('[KANE] WebRTC')) {
      logs.push(`${name} ${text.split('\n')[0]}`);
    }
  });
  page.on('pageerror', (error) => logs.push(`${name} PAGE ERROR ${String(error)}`));
  await page.addInitScript(installNetworkShim, { lag, jitter, noWebrtc });
  await page.goto(`${base}/?game=kane`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => globalThis.__KANE_GAME?.scene?.isActive?.('KaneMenu'), null, { timeout: 60_000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => globalThis.__KANE_GAME.scene.getScene('KaneMenu').openLobby());
  return { browser, page, name };
}


function snapshot(player) {
  return player.page.evaluate(() => {
    const scene = globalThis.__KANE_GAME.scene.getScene('KaneBattlefield');
    return {
      tick: scene.simTick,
      stalls: scene.stallCount,
      started: scene.matchLink?.mode ?? null,
      now: scene.matchLink?.currentMode() ?? null,
      delayTicks: scene.matchDelayTicks,
      rttMs: scene.matchRttMs === null ? null : Math.round(scene.matchRttMs),
      link: scene.linkText?.text ?? null,
      outOfSync: scene.outOfSync,
    };
  });
}

const host = await openPlayer('host');
const guest = await openPlayer('guest');
let failed = false;
try {
  await host.page.getByRole('button', { name: /create/i }).click();
  await host.page.waitForFunction(
    () => /^[A-Z0-9]{4,8}$/.test(document.querySelector('[role=dialog] h2')?.textContent ?? ''),
    null,
    { timeout: 20_000 },
  );
  const code = await host.page.locator('[role=dialog] h2').textContent();
  await guest.page.getByRole('button', { name: /^join/i }).first().click();
  await guest.page.locator('[role=dialog] input').fill(code);
  await guest.page.locator('[role=dialog] input').press('Enter');
  await host.page.getByRole('button', { name: /start/i }).click({ timeout: 20_000 });

  const startedAt = Date.now();
  for (const player of [host, guest]) {
    await player.page.waitForFunction(() => globalThis.__KANE_GAME?.scene?.isActive?.('KaneBattlefield'), null, {
      timeout: 30_000,
    });
    await player.page.waitForFunction(() => globalThis.__KANE_GAME.scene.getScene('KaneBattlefield').simTick > 0, null, {
      timeout: 30_000,
    });
  }
  console.log(`mpMatch: lobby ${code}, first tick after ${Date.now() - startedAt} ms`);

  // Both players keep giving orders, as a real match would.
  const orders = setInterval(() => {
    for (const player of [host, guest]) {
      player.page
        .evaluate(() => {
          const scene = globalThis.__KANE_GAME.scene.getScene('KaneBattlefield');
          const mine = scene.world.units.filter((u) => u.team === scene.me).map((u) => u.id);
          scene.lockstep?.issue(scene.simTick, {
            team: scene.me,
            unitIds: mine.slice(0, 5),
            kind: 'move',
            x: 400 + Math.random() * 600,
            y: 300 + Math.random() * 400,
          });
        })
        .catch(() => undefined);
    }
  }, 400);
  if (dropAt !== null) {
    setTimeout(() => {
      console.log('mpMatch: closing the guest\'s direct link');
      void guest.page.evaluate(() => window.__peers.forEach((peer) => peer.close()));
    }, dropAt);
  }

  if (process.env.MP_RELOAD_AT) {
    const who = process.env.MP_RELOAD_WHO === 'host' ? host : guest;
    setTimeout(async () => {
      const before = await snapshot(who);
      const reloadedAt = Date.now();
      console.log(`mpMatch: reloading the ${who.name}'s page at tick ${before.tick}`);
      await who.page.reload({ waitUntil: 'domcontentloaded' });
      await who.page.waitForFunction(
        (tick) => globalThis.__KANE_GAME?.scene?.getScene('KaneBattlefield')?.simTick > tick + 20,
        before.tick,
        { timeout: 60_000 },
      );
      console.log(`mpMatch: the ${who.name} was back and past that tick ${Date.now() - reloadedAt} ms after the reload`);
    }, Number(process.env.MP_RELOAD_AT));
  }

  if (process.env.MP_HIDE_AT) {
    setTimeout(() => {
      console.log("mpMatch: hiding the guest's tab");
      void guest.page.evaluate(() => {
        // What a browser does to a hidden tab: it reports hidden and stops giving frames.
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        globalThis.__KANE_GAME.loop.sleep();
      });
    }, Number(process.env.MP_HIDE_AT));
  }

  if (process.env.MP_LEAVE_AT) {
    await host.page.waitForTimeout(Number(process.env.MP_LEAVE_AT));
    clearInterval(orders);
    console.log('mpMatch: the guest closes the browser');
    await guest.browser.close();
    const leftAt = Date.now();
    await host.page.waitForFunction(
      () => globalThis.__KANE_GAME.scene.getScene('KaneBattlefield').matchResult === 'victory',
      null,
      { timeout: 60_000 },
    );
    console.log(`mpMatch: the host was given the win ${((Date.now() - leftAt) / 1000).toFixed(1)} s after the guest left`);
    for (const line of logs.filter((l) => !/ mp stall /.test(l))) console.log(line);
    await host.browser.close();
    process.exit(0);
  }

  const measure = async (label) => {
    const first = [await snapshot(host), await snapshot(guest)];
    const measuredFrom = Date.now();
    await host.page.waitForTimeout(runMs);
    // A hidden tab answers slowly, so do not let its snapshot hold up the other's.
    const last = await Promise.all([snapshot(host), snapshot(guest)]);
    const seconds = (Date.now() - measuredFrom) / 1000;
    [host, guest].forEach((player, i) => {
      const rate = (last[i].tick - first[i].tick) / seconds;
      console.log(`mpMatch: ${label} ${player.name} ${rate.toFixed(1)} ticks/s (20 is full speed)`, JSON.stringify(last[i]));
      if (rate < minRate || last[i].outOfSync) failed = true;
    });
  };
  await measure('match');

  if (process.env.MP_REMATCH) {
    // The guest presses Rematch a moment after the host, as two people would.
    await host.page.evaluate(() => globalThis.__KANE_GAME.scene.getScene('KaneBattlefield').rematchSameSkirmish());
    await guest.page.waitForTimeout(700);
    await guest.page.evaluate(() => globalThis.__KANE_GAME.scene.getScene('KaneBattlefield').rematchSameSkirmish());
    for (const player of [host, guest]) {
      await player.page.waitForFunction(
        () => {
          const scene = globalThis.__KANE_GAME.scene.getScene('KaneBattlefield');
          return scene.pvpMatch?.rematchIndex === 1 && scene.simTick > 20;
        },
        null,
        { timeout: 40_000 },
      );
    }
    await measure('rematch');
  }
  clearInterval(orders);
} catch (error) {
  failed = true;
  console.error('mpMatch: failed', error);
} finally {
  for (const line of logs.filter((l) => !/ mp stall /.test(l))) console.log(line);
  await host.browser.close();
  await guest.browser.close();
}
process.exit(failed ? 1 : 0);
