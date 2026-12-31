/**
 * The bar that says a friend invites this player to a game. It shows over the picker and over any
 * game, takes no focus and stops nothing: the player may be in the middle of one.
 *
 * Called by: src/social/accountWatch.ts. Tested by: inviteNotice.test.ts
 */
import { getGameManifest, type GameManifest } from '../../games/registry';
import { t } from '../../i18n';
import { avatarCanvas } from '../../social/avatar';
import type { Face } from '../../social/faces';
import type { Invite } from '../../social/social';
import { el, INVITE_NOTICE_ID, keepFromPhaser, SHEET_PLAIN, SHEET_PRIMARY, sheetButton } from './hubSheet';
import { isPhoneSizedScreen } from './screenSize';

/** A player tapping away at a game must not answer a bar that has only just appeared under the finger. */
const ARMED_AFTER_MS = 1000;

export interface ShownInvite {
  from: Face;
  game: GameManifest;
  code: string;
}

/** One at a time, only from a friend who is still there to play, and only to a game for two. */
export function inviteToShow(invites: Record<string, Invite>, faces: readonly Face[]): ShownInvite | null {
  for (const from of faces) {
    const invite = from.online && !from.me ? invites[from.uid] : undefined;
    const game = invite && getGameManifest(invite.game);
    if (game?.friendLobby && invite?.code) return { from, game, code: invite.code };
  }
  return null;
}

/** A page load, as for a shared link: it ends whatever game is open, its sound and any match. */
export function inviteHref({ game, code }: Pick<ShownInvite, 'game' | 'code'>): string {
  return `/?${new URLSearchParams({ game: game.id, join: code }).toString()}`;
}

let shown = '';

export function showInviteNotice(invite: ShownInvite | null, answered?: (from: string) => Promise<void>): void {
  const key = invite ? [invite.from.uid, invite.from.name, invite.from.avatar, invite.game.id, invite.code].join('|') : '';
  if (key === shown) return;
  shown = key;
  document.getElementById(INVITE_NOTICE_ID)?.remove();
  if (!invite) return;

  const { from, game } = invite;
  const tooSmall = !!game.bigScreenOnly && isPhoneSizedScreen(window.innerWidth, window.innerHeight);
  const words = { name: from.name || t('social.noName'), game: t(game.title) };
  const answer = async (): Promise<void> => {
    // Offline, the database keeps the removal for later and never settles.
    await Promise.race([answered?.(from.uid).catch(() => undefined), new Promise((done) => setTimeout(done, 1000))]);
  };

  const root = el(
    'div',
    'fixed inset-x-0 top-3 z-[10001] mx-auto flex w-[min(460px,calc(100%-24px))] flex-wrap items-center justify-end gap-2 rounded-2xl border border-[#9dff6a]/60 bg-[#12253c] p-3 font-sans text-[#f5f8ff] shadow-[0_12px_40px_rgba(0,0,0,0.6)]',
  );
  root.id = INVITE_NOTICE_ID;
  root.setAttribute('role', 'alert');
  const text = el('div', 'min-w-40 flex-1 text-sm font-extrabold', t('invite.match', words));
  if (tooSmall) text.append(el('div', 'mt-1 text-[13px] font-normal text-[#bdcce0]', t('menu.bigScreen')));
  const buttons = [sheetButton(t('invite.later'), SHEET_PLAIN, answer)];
  if (!tooSmall) {
    buttons.unshift(
      sheetButton(t('lobby.joinConfirm'), SHEET_PRIMARY, async () => {
        await answer();
        window.location.assign(inviteHref(invite));
      }),
    );
  }
  for (const button of buttons) button.disabled = true;
  setTimeout(() => buttons.forEach((button) => (button.disabled = false)), ARMED_AFTER_MS);
  root.append(avatarCanvas(from.avatar, 44), text, ...buttons);
  root.addEventListener('keydown', (event) => event.stopPropagation()); // Enter here is not Enter in the game
  keepFromPhaser(root);
  document.body.append(root);
}
