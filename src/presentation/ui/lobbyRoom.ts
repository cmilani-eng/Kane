/**
 * The room in the friend lobby where both players' characters walk about while they wait. A tap
 * or the arrow keys set where a character is heading; the database carries only that spot, and
 * each browser walks the character there.
 *
 * Called by: ./lobbyCard.ts. Tested by: lobbyRoom.test.ts
 */
import { paintShapes } from '../../games/movie-animator/movieShapes';
import { t } from '../../i18n';
import { avatarShapes, DEFAULT_AVATAR } from '../../social/avatar';
import { getFaces } from '../../social/faces';
import { askFriend, joinRoom, sendInvite, watchFriends, watchPlayer, type FriendState, type Player, type Spot } from '../../social/social';
import { el, SHEET_NOTE, SHEET_PLAIN, sheetButton, type HubSheet } from './hubSheet';
import { showProfilePanel } from './profilePanel';

const W = 440;
const H = 200;
const SIZE = 84;
/** Room widths a second. */
const SPEED = 0.3;
/** Held keys move the spot every frame; it is sent no more often than this. */
const SEND_MS = 120;
const STRIDE_MS = 620;

const KEYS: Record<string, Spot> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const clamp = (n: number): number => Math.min(1, Math.max(0, n));

/** One step of at most `reach` towards `to`. */
export function stepTowards(from: Spot, to: Spot, reach: number): Spot {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const far = Math.hypot(dx, dy);
  return far === 0 || far <= reach ? to : { x: from.x + (dx / far) * reach, y: from.y + (dy / far) * reach };
}

/** Where a spot is drawn: the feet stay on the ground, below the sky and inside the edges. */
export function spotOnCanvas(spot: Spot): Spot {
  return { x: 40 + spot.x * (W - 80), y: 118 + spot.y * (H - 118 - 24) };
}

export function spotFromCanvas(point: Spot): Spot {
  return { x: clamp((point.x - 40) / (W - 80)), y: clamp((point.y - 118) / (H - 118 - 24)) };
}

interface Walker {
  at: Spot;
  to: Spot;
  facing: 1 | -1;
  player: Player | null;
  stop: () => void;
}

export interface LobbyRoom {
  readonly code: string;
  readonly root: HTMLElement;
  leave(): void;
}

export function openLobbyRoom(code: string, uid: string, host: boolean): LobbyRoom {
  const root = el('div', 'mt-4');
  const canvas = el('canvas', 'block w-full cursor-pointer touch-none rounded-2xl');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('lobby.room'));
  const social = el('div', 'mt-2 flex flex-wrap justify-center gap-2');
  const status = el('p', SHEET_NOTE);
  status.setAttribute('role', 'status');
  root.append(canvas, el('p', SHEET_NOTE, t('lobby.walkTip')), social, status);

  const walkers = new Map<string, Walker>();
  let friends: Record<string, FriendState> = {};
  let faces = getFaces();
  let profile: HubSheet | null = null;
  const held = new Set<string>();
  let sendAt = 0;
  let unsent = false;

  const addWalker = (id: string, at: Spot): Walker => {
    const walker: Walker = { at, to: at, facing: at.x < 0.5 ? 1 : -1, player: null, stop: () => undefined };
    walkers.set(id, walker);
    walker.stop = watchPlayer(id, (player) => {
      walker.player = player;
      showSocial();
    });
    return walker;
  };

  /**
   * Make a character first. Then the host, alone, can invite the friends who are online; and once
   * the other player is here and has a profile, there is the friend button.
   */
  function showSocial(): void {
    faces = getFaces();
    const buttons: HTMLElement[] = [];
    if (!me.player) {
      buttons.push(
        sheetButton(t('lobby.makeCharacter'), SHEET_PLAIN, () => {
          profile = showProfilePanel({ onClose: () => (profile = null) });
        }),
      );
    } else {
      for (const face of host && walkers.size === 1 ? faces : []) {
        if (face.me || !face.online) continue;
        const name = face.name || t('social.noName');
        buttons.push(
          sheetButton(t('lobby.invite', { name }), SHEET_PLAIN, async () => {
            status.textContent = await sendInvite(uid, face.uid, { game: 'kane', code }).then(
              () => t('invite.sent', { name }),
              () => t('social.failed'),
            );
          }),
        );
      }
      for (const [id, { player }] of walkers) {
        if (id === uid || !player || friends[id] === 'yes') continue;
        const name = player.name || t('social.noName');
        buttons.push(
          sheetButton(t('lobby.addFriend', { name }), SHEET_PLAIN, async () => {
            status.textContent = await askFriend(uid, id).then(() => t('social.asked'), () => t('social.askFailed'));
          }),
        );
      }
    }
    social.replaceChildren(...buttons);
  }

  const start = { x: host ? 0.25 : 0.75, y: 0.5 };
  const me: Walker = { at: start, to: start, facing: host ? 1 : -1, player: null, stop: () => undefined };
  walkers.set(uid, me);
  me.stop = watchPlayer(uid, (player) => {
    me.player = player;
    showSocial();
  });
  const stopFriends = watchFriends(uid, (next) => {
    friends = next;
    showSocial();
  });
  const room = joinRoom(code, uid, start, (spots) => {
    for (const [id, walker] of walkers) {
      if (id === uid || spots[id]) continue;
      walker.stop();
      walkers.delete(id);
      showSocial();
    }
    for (const [id, spot] of Object.entries(spots)) {
      if (id !== uid) (walkers.get(id) ?? addWalker(id, spot)).to = spot;
    }
  });

  const head = (to: Spot): void => {
    me.to = to;
    unsent = true;
  };
  canvas.addEventListener('pointerdown', (event) => {
    const box = canvas.getBoundingClientRect();
    head(spotFromCanvas({ x: ((event.clientX - box.left) / box.width) * W, y: ((event.clientY - box.top) / box.height) * H }));
  });
  const onKey = (event: KeyboardEvent): void => {
    if (!KEYS[event.key]) return;
    if (event.type === 'keyup') {
      if (held.delete(event.key) && held.size === 0) head(me.at); // let go: stop here
      return;
    }
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault(); // the arrows would scroll the card
    held.add(event.key);
  };
  const letGo = (): void => held.clear(); // a key released in another window sends no keyup
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', letGo);

  const ctx = canvas.getContext('2d');
  let last = performance.now();
  let frame = requestAnimationFrame(function draw(now) {
    frame = requestAnimationFrame(draw);
    if (faces !== getFaces()) showSocial(); // a friend came online or left
    const reach = SPEED * Math.min(0.1, (now - last) / 1000);
    last = now;
    if (held.size > 0) {
      const way = [...held].reduce((sum, key) => ({ x: sum.x + KEYS[key]!.x, y: sum.y + KEYS[key]!.y }), { x: 0, y: 0 });
      // A little ahead, so the friend's copy keeps walking until the next spot arrives.
      head({ x: clamp(me.at.x + way.x * 0.08), y: clamp(me.at.y + way.y * 0.08) });
    }
    if (unsent && now >= sendAt) {
      unsent = false;
      sendAt = now + SEND_MS;
      room.walkTo({ x: Math.round(me.to.x * 1000) / 1000, y: Math.round(me.to.y * 1000) / 1000 });
    }
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintGround(ctx);
    const drawn = [...walkers].map(([id, walker]) => {
      const next = stepTowards(walker.at, walker.to, reach);
      const walking = next.x !== walker.at.x || next.y !== walker.at.y;
      if (next.x !== walker.at.x) walker.facing = next.x > walker.at.x ? 1 : -1;
      walker.at = next;
      return { id, walker, walking, spot: spotOnCanvas(next) };
    });
    drawn.sort((a, b) => a.spot.y - b.spot.y); // nearer characters stand in front
    for (const { id, walker, walking, spot } of drawn) {
      paintShapes(
        ctx,
        avatarShapes(walker.player?.avatar ?? DEFAULT_AVATAR, spot.x, spot.y, SIZE, {
          walking,
          phase: (now % STRIDE_MS) / STRIDE_MS,
          facing: walker.facing,
        }),
      );
      const name = walker.player?.name || (id === uid ? t('lobby.you') : t('social.noName'));
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(5, 16, 29, 0.85)';
      ctx.strokeText(name, spot.x, spot.y + 18);
      ctx.fillStyle = id === uid ? '#ffe28a' : '#ffffff';
      ctx.fillText(name, spot.x, spot.y + 18);
    }
  });

  return {
    code,
    root,
    leave(): void {
      cancelAnimationFrame(frame);
      profile?.close(); // the match can start while it is open
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      stopFriends();
      for (const walker of walkers.values()) walker.stop();
      room.leave();
      root.remove();
    },
  };
}

function paintGround(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, 96);
  sky.addColorStop(0, '#3a6fb0');
  sky.addColorStop(1, '#a9d8f5');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 96);
  ctx.fillStyle = '#3d9158';
  ctx.beginPath();
  ctx.ellipse(W * 0.22, 100, 150, 34, 0, 0, Math.PI * 2);
  ctx.ellipse(W * 0.8, 102, 170, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#58b46f';
  ctx.fillRect(0, 92, W, H - 92);
}
