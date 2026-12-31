/**
 * The invite sheet: pick a friend who is online, then a game. A game with a friend lobby opens for
 * this player too, in the lobby the friend is invited to. From inside a game it is for that game only.
 *
 * Called by: ../scenes/GamePickerScene.ts, inviteKey.ts (loaded on demand: it needs Firebase)
 */
import { GAME_REGISTRY, type GameManifest } from '../../games/registry';
import { t } from '../../i18n';
import { getLobbySession } from '../../networking/lobbySingleton';
import { avatarCanvas } from '../../social/avatar';
import { getFaces } from '../../social/faces';
import { sendInvite } from '../../social/social';
import {
  el,
  openHubSheet,
  SHEET_HEADING,
  SHEET_NOTE,
  SHEET_PLAIN,
  SHEET_PRIMARY,
  sheetButton,
  type HubSheet,
  type HubSheetOptions,
} from './hubSheet';
import { isPhoneSizedScreen } from './screenSize';

const FRIEND = [
  'flex w-24 cursor-pointer flex-col items-center rounded-xl border-2 border-transparent bg-white/10 p-2 text-[#f5f8ff]',
  'aria-pressed:border-[#ffe28a] aria-pressed:bg-white/25 focus-visible:outline-2 focus-visible:outline-[#7be0ff]',
  'disabled:cursor-not-allowed disabled:opacity-50',
].join(' ');

/** `play` opens the game, for one with a friend lobby. `here` is the game being played, if any. */
export function showInvitePanel(
  { onClose }: HubSheetOptions,
  picked: string | null,
  play: (game: GameManifest) => void,
  here?: GameManifest,
): HubSheet {
  let drawn = getFaces();
  // Friends come and go while the sheet is open.
  const timer = window.setInterval(() => drawn !== getFaces() && showFriends(), 400);
  const sheet = openHubSheet('kane-invite-panel', 'invite.title', () => {
    window.clearInterval(timer);
    onClose();
  });
  const friends = el('div', 'flex flex-wrap gap-2');
  const status = el('p', `${SHEET_NOTE} min-h-5`);
  status.setAttribute('role', 'status');
  const small = isPhoneSizedScreen(window.innerWidth, window.innerHeight);
  const games = here
    ? [sheetButton(t('invite.here', { game: t(here.title) }), SHEET_PRIMARY, () => invite(here))]
    : GAME_REGISTRY.filter((game) => !game.bigScreenOnly || !small).map((game) =>
        sheetButton(`${game.friendLobby ? '👥 ' : ''}${t(game.title)}`, SHEET_PLAIN, () => invite(game)),
      );
  const list = el('div', `flex flex-wrap gap-2 ${here ? 'mt-4' : ''}`);
  list.append(...games);

  function showFriends(): void {
    const at = [...friends.children].indexOf(document.activeElement!);
    drawn = getFaces();
    const people = drawn.filter((face) => !face.me);
    const online = people.filter((face) => face.online);
    if (!online.some((face) => face.uid === picked)) picked = online.length === 1 ? online[0]!.uid : null;
    friends.replaceChildren(
      ...people.map((face) => {
        const button = el('button', FRIEND);
        button.type = 'button';
        button.disabled = !face.online;
        button.setAttribute('aria-pressed', String(face.uid === picked));
        button.append(
          avatarCanvas(face.avatar, 44),
          el('span', 'w-full truncate text-xs font-extrabold', face.name || t('social.noName')),
          el('span', 'min-h-4 text-xs font-extrabold text-[#6dff8f]', face.online ? t('social.online') : ''),
        );
        button.addEventListener('click', () => {
          picked = face.uid;
          showFriends();
        });
        return button;
      }),
    );
    if (at >= 0) (friends.children[at] as HTMLElement | undefined)?.focus(); // it was just redrawn
    if (people.length === 0) friends.append(el('p', SHEET_NOTE, t('social.noFriends')));
    else if (online.length === 0) friends.append(el('p', SHEET_NOTE, t('invite.nobody')));
  }

  const say = (text: string): void => {
    status.textContent = text;
    status.scrollIntoView({ block: 'nearest' }); // on a phone it is below the fold
  };

  async function invite(game: GameManifest): Promise<void> {
    const me = drawn.find((face) => face.me);
    const friend = drawn.find((face) => face.uid === picked);
    if (!me || !friend) {
      say(t('invite.who'));
      return;
    }
    // A game with a room of its own opens that; the others that are played together meet in Kane's lobby.
    const lobby = game.friendLobby && !game.hostRoom ? getLobbySession() : null;
    try {
      await lobby?.host();
      const code = game.hostRoom ? await game.hostRoom() : lobby?.peek().code;
      if (lobby && !code) throw new Error('no lobby');
      if (!sheet.root.isConnected) return void lobby?.leave(); // closed meanwhile
      await sendInvite(me.uid, friend.uid, { game: game.id, ...(code ? { code } : {}) });
    } catch (error) {
      console.warn('[KANE] invite did not send', error);
      void lobby?.leave();
      say(t('social.failed'));
      return;
    }
    say(t('invite.sent', { name: friend.name || t('social.noName') }));
    if (!game.friendLobby) return;
    sheet.close();
    play(game);
  }

  showFriends();
  sheet.content.append(
    el('h3', SHEET_HEADING, t('invite.who')),
    friends,
    ...(here ? [] : [el('h3', SHEET_HEADING, t('invite.which'))]),
    list,
    el('p', SHEET_NOTE, t(!here ? 'invite.note' : here.friendLobby ? 'invite.toLobby' : 'invite.alone')),
    status,
  );
  return sheet;
}
