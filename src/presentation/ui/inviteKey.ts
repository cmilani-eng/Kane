/**
 * The key beside "← Games" that invites a friend to the game being played, if friends can play it
 * together. It shows while a friend is online. The game stands still while its sheet is open.
 *
 * Called by: ../scenes/GamePickerScene.ts (which game is open), src/social/accountWatch.ts (friends
 * come and go), and the games whose corner is laid out differently.
 * Tested by: inviteKey.test.ts
 */
import type Phaser from 'phaser';
import type { GameManifest } from '../../games/registry';
import { t } from '../../i18n';
import { getFaces, type Face } from '../../social/faces';
import { el, keepFromPhaser } from './hubSheet';

/** CSS pixels from the top left. */
interface Spot {
  left: number;
  top: number;
}

/** Just past the pill that createBackPill draws. */
const BESIDE_PILL: Spot = { left: 108, top: 12 };

const KEY = [
  'fixed z-[60] flex h-[27px] w-7 cursor-pointer items-center justify-center rounded-full border border-[#ffe28a]/50',
  'bg-[rgb(18_37_60/0.85)] p-0 text-[#ffe28a] shadow-[0_4px_14px_rgb(0_0_0/0.28)] hover:brightness-125',
  'focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50',
  "after:absolute after:-inset-y-2 after:-right-2 after:left-0 after:content-['']", // a finger needs more than the eye
].join(' ');

/** A person and a plus. */
const ICON =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M19 7v7M15.5 10.5h7"/></svg>';

let playing: { phaser: Phaser.Game; game: GameManifest; spot: Spot | null; toLobby?: () => void } | null = null;
let key: HTMLButtonElement | null = null;

/** The game that has just opened, or null back at the picker. */
export function setPlaying(phaser: Phaser.Game, game: GameManifest | null): void {
  playing = game?.friendLobby ? { phaser, game, spot: BESIDE_PILL } : null;
  drawInviteKey();
}

/**
 * For a game that has something else in that corner; null while nobody can be invited. `toLobby` goes
 * to the game's lobby: it is called once the lobby is open and the friend invited.
 */
export function placeInviteKey(spot: Spot | null = BESIDE_PILL, toLobby?: () => void): void {
  if (!playing) return;
  playing.spot = spot;
  playing.toLobby = toLobby;
  drawInviteKey();
}

export const someoneToInvite = (faces: readonly Face[]): boolean => faces.some((face) => face.online && !face.me);

export function drawInviteKey(): void {
  const spot = playing?.spot;
  if (!spot || !someoneToInvite(getFaces())) {
    key?.remove();
    key = null;
    return;
  }
  if (!key) {
    key = el('button', KEY);
    key.type = 'button';
    key.innerHTML = ICON;
    key.addEventListener('mousedown', (event) => event.preventDefault()); // no focus: Space is the game's
    key.addEventListener('click', () => void open());
    keepFromPhaser(key);
    document.body.append(key);
  }
  key.title = t('invite.title');
  key.setAttribute('aria-label', key.title);
  key.style.left = `${spot.left}px`;
  key.style.top = `${spot.top}px`;
}

async function open(): Promise<void> {
  const now = playing;
  try {
    const { showInvitePanel } = await import('./invitePanel');
    if (!now || playing !== now || !now.spot || now.phaser.isPaused) return; // left, or pressed twice, while it loaded
    now.phaser.pause();
    showInvitePanel({ onClose: () => now.phaser.resume() }, null, () => now.toLobby?.(), now.game);
  } catch (error) {
    console.warn('[KANE] the invite sheet did not open', error);
  }
}
