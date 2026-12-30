/**
 * The profile sheet: the player's name and character, their friend code and their friends.
 * Looking makes no account; a guest one is made the first time a profile is saved.
 *
 * Called by: ../scenes/GamePickerScene.ts, ./lobbyCard.ts (loaded on demand: it needs Firebase)
 */
import { getCurrentAuthUser, signOutAccount } from '../../firebase/auth';
import { STICK_HEX } from '../../games/movie-animator/movieFigure';
import { STICK_COLORS, type StickColor } from '../../games/movie-animator/movieRules';
import { css } from '../../games/movie-animator/movieShapes';
import { t } from '../../i18n';
import { avatarCanvas, avatarParts, DEFAULT_AVATAR, OWNER_AVATAR } from '../../social/avatar';
import { isOwner } from '../../social/ownerState';
import {
  acceptFriend,
  askFriend,
  cleanName,
  currentUid,
  findByCode,
  getPlayer,
  NAME_MAX,
  refuseFriend,
  removeFriend,
  savePlayer,
  socialReady,
  watchFriends,
  type FriendState,
  type Player,
} from '../../social/social';
import { showAuthPanel } from './authPanel';
import {
  el,
  openHubSheet,
  SHEET_HEADING,
  SHEET_INPUT,
  SHEET_NOTE,
  SHEET_PLAIN,
  SHEET_PRIMARY,
  sheetButton,
  type HubSheet,
  type HubSheetOptions,
} from './hubSheet';

const PICK =
  'flex size-12 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-transparent bg-white/10 p-0 aria-pressed:border-[#ffe28a] aria-pressed:bg-white/25 focus-visible:outline-2 focus-visible:outline-[#7be0ff]';
const ROW = 'flex flex-wrap items-center gap-2 rounded-xl bg-white/6 px-3 py-2';

export function showProfilePanel({ onClose }: HubSheetOptions): HubSheet {
  let stopFriends = (): void => {};
  const sheet = openHubSheet('kane-profile', 'hub.profile', () => {
    stopFriends();
    onClose();
  });
  const { content } = sheet;

  async function load(): Promise<void> {
    stopFriends();
    if (!socialReady()) {
      content.replaceChildren(el('p', SHEET_NOTE, t('social.offline')));
      return;
    }
    content.replaceChildren(el('p', SHEET_NOTE, t('social.loading')));
    try {
      const uid = await currentUid();
      const player = uid ? await getPlayer(uid) : null;
      if (sheet.root.isConnected) render(uid, player);
    } catch (error) {
      console.warn('[KANE] profile did not load', error);
      content.replaceChildren(
        el('p', SHEET_NOTE, t('social.offline')),
        sheetButton(t('board.retry'), SHEET_PLAIN, load),
      );
    }
  }

  function render(uid: string | null, player: Player | null): void {
    content.replaceChildren(...characterForm(player));
    const email = getCurrentAuthUser()?.email;
    if (email) content.prepend(el('p', SHEET_NOTE, t('social.loggedIn', { email })));
    if (uid && player) content.append(...friendsPart(uid, player));
    else content.append(el('h3', SHEET_HEADING, t('social.friends')), el('p', SHEET_NOTE, t('social.saveFirst')));
    content.append(accountPart(uid));
  }

  function characterForm(player: Player | null): HTMLElement[] {
    let avatar = player?.avatar ?? DEFAULT_AVATAR;

    const preview = el('div', 'flex justify-center');
    const label = el('label', 'mb-1 block text-sm font-extrabold', t('social.name'));
    label.htmlFor = 'kane-profile-name';
    const name = el('input', SHEET_INPUT);
    name.id = 'kane-profile-name';
    name.maxLength = NAME_MAX;
    name.autocomplete = 'off';
    name.value = player?.name ?? ''; // never the account's own name: it can be a child's real one

    const people = el('div', 'flex flex-wrap gap-2');
    const colors = el('div', 'flex flex-wrap gap-2');
    const pick = (parts: Partial<{ person: StickColor; color: StickColor }>): void => {
      const now = { ...avatarParts(avatar), ...parts };
      avatar = `${now.person}-${now.color}`;
      paint();
    };
    const choice = (text: string, pressed: boolean, face: HTMLElement, onClick: () => void): HTMLButtonElement => {
      const button = el('button', PICK);
      button.type = 'button';
      button.setAttribute('aria-label', text);
      button.setAttribute('aria-pressed', String(pressed));
      button.append(face);
      button.addEventListener('click', () => {
        const at = [...content.querySelectorAll(`.${CSS.escape('size-12')}`)].indexOf(button);
        onClick();
        content.querySelectorAll<HTMLElement>(`.${CSS.escape('size-12')}`)[at]?.focus(); // it was just redrawn
      });
      return button;
    };
    function paint(): void {
      const crowned = avatar === OWNER_AVATAR;
      const now = avatarParts(avatar);
      preview.replaceChildren(avatarCanvas(avatar, 150));
      people.replaceChildren(
        ...(isOwner()
          ? [choice(t('social.ownerAvatar'), crowned, avatarCanvas(OWNER_AVATAR, 44), () => {
              avatar = OWNER_AVATAR;
              paint();
            })]
          : []),
        ...STICK_COLORS.map((person, i) =>
          choice(`${t('social.person')} ${i + 1}`, !crowned && now.person === person, avatarCanvas(`${person}-${now.color}`, 44), () => pick({ person })),
        ),
      );
      colors.replaceChildren(
        ...STICK_COLORS.map((color) => {
          const dot = el('span', 'size-8 rounded-full border border-white/40');
          dot.style.background = css(STICK_HEX[color]);
          return choice(t(`movie.stick.${color}`), !crowned && now.color === color, dot, () => pick({ color }));
        }),
      );
    }
    paint();

    const status = el('p', `${SHEET_NOTE} min-h-5`);
    status.setAttribute('role', 'status');
    const save = sheetButton(t('social.save'), `${SHEET_PRIMARY} mt-4 w-full`, async () => {
      const clean = cleanName(name.value);
      if (!clean) {
        status.textContent = t('social.nameBad');
        name.focus();
        return;
      }
      try {
        const uid = await savePlayer(clean, avatar);
        if (player) {
          player.name = clean;
          player.avatar = avatar;
          status.textContent = t('social.saved');
        } else if (sheet.root.isConnected) {
          render(uid, await getPlayer(uid)); // the first save opens the friends part
        }
      } catch (error) {
        console.warn('[KANE] profile did not save', error);
        status.textContent = t('social.failed');
      }
    });
    return [
      preview,
      label,
      name,
      el('p', SHEET_NOTE, t('social.nameHint')),
      el('h3', SHEET_HEADING, t('social.person')),
      people,
      el('h3', SHEET_HEADING, t('social.color')),
      colors,
      save,
      status,
    ];
  }

  function friendsPart(uid: string, player: Player): HTMLElement[] {
    const code = el('p', 'my-2 select-text text-lg font-black tracking-wide text-[#7be0ff]', t('social.code', { code: player.code }));
    const input = el('input', `${SHEET_INPUT} flex-1 uppercase placeholder:normal-case`);
    input.placeholder = t('social.addCode');
    input.setAttribute('aria-label', t('social.addCode'));
    input.maxLength = 6;
    input.autocomplete = 'off';
    const status = el('p', `${SHEET_NOTE} min-h-5`);
    status.setAttribute('role', 'status');
    const list = el('div', 'flex flex-col gap-2');

    const say = async (work: () => Promise<string>): Promise<void> => {
      status.textContent = await work().catch(() => t('social.askFailed'));
    };
    const add = sheetButton(t('social.add'), SHEET_PRIMARY, () =>
      say(async () => {
        const typed = input.value.trim().toUpperCase();
        if (typed === player.code) return t('social.codeOwn');
        const them = /^[A-Z0-9]{6}$/.test(typed) ? await findByCode(typed) : null;
        if (!them) return t('social.codeUnknown');
        await askFriend(uid, them);
        input.value = '';
        return t('social.asked');
      }),
    );
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') add.click();
    });

    let latest = 0;
    const show = async (friends: Record<string, FriendState>): Promise<void> => {
      const turn = ++latest;
      const people = await Promise.all(
        Object.entries(friends)
          .filter(([, state]) => state !== 'no')
          .map(async ([them, state]) => ({ them, state, who: await getPlayer(them).catch(() => null) })),
      );
      if (turn !== latest) return; // a newer list is already on its way
      people.sort((a, b) => a.state.localeCompare(b.state)); // 'asked' before 'yes'
      list.replaceChildren(
        ...people.map(({ them, state, who }) => {
          const row = el('div', ROW);
          const name = who?.name || t('social.noName');
          const act = (label: string, style: string, work: (me: string, them: string) => Promise<void>): HTMLButtonElement =>
            sheetButton(label, style, () => work(uid, them).catch(() => void (status.textContent = t('social.failed'))));
          row.append(
            avatarCanvas(who?.avatar ?? DEFAULT_AVATAR, 44),
            el('span', 'min-w-24 flex-1 font-extrabold', state === 'asked' ? t('social.wantsYou', { name }) : name),
            ...(state === 'asked'
              ? [act(t('social.accept'), SHEET_PRIMARY, acceptFriend), act(t('social.refuse'), SHEET_PLAIN, refuseFriend)]
              : [act(t('social.remove'), SHEET_PLAIN, removeFriend)]),
          );
          return row;
        }),
      );
      if (people.length === 0) list.append(el('p', SHEET_NOTE, t('social.noFriends')));
    };
    stopFriends();
    stopFriends = watchFriends(uid, (friends) => void show(friends));

    const addRow = el('div', 'flex gap-2');
    addRow.append(input, add);
    return [el('h3', SHEET_HEADING, t('social.friends')), code, addRow, status, list];
  }

  function accountPart(uid: string | null): HTMLElement {
    const box = el('div', 'mt-5 border-t border-white/15 pt-3');
    const user = getCurrentAuthUser();
    if (user && !user.isAnonymous) {
      box.append(sheetButton(t('social.logout'), SHEET_PLAIN, () => signOutAccount().then(load)));
    } else {
      box.append(
        el('p', SHEET_NOTE, t('social.guestNote')),
        sheetButton(t('social.login'), SHEET_PLAIN, () =>
          showAuthPanel({ onAuthed: () => void load(), onClose: () => sheet.focus() }),
        ),
      );
    }
    if (uid) box.append(el('p', 'mt-3 mb-0 select-text text-[11px] text-[#8fa7c2]', t('social.id', { id: uid })));
    return box;
  }

  void load();
  return sheet;
}
