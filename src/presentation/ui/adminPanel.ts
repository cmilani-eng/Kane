/**
 * The owner's sheet: read suggestions, ban players and let them back in, and give players the
 * Fighter Heroes fighters free. The picker only shows its button to the owner, and database.rules.json refuses these reads and writes to everybody else.
 *
 * Called by: ../scenes/GamePickerScene.ts (loaded on demand: it needs Firebase)
 * Tested by: adminPanel.test.ts
 */
import { t } from '../../i18n';
import { avatarCanvas, DEFAULT_AVATAR } from '../../social/avatar';
import { currentUid, giveFighters, removeIdea, setBan, watchAdminData, type AdminData, type Player } from '../../social/social';
import {
  el,
  openHubSheet,
  SHEET_DANGER,
  SHEET_HEADING,
  SHEET_INPUT,
  SHEET_NOTE,
  SHEET_PLAIN,
  sheetButton,
  type HubSheet,
  type HubSheetOptions,
} from './hubSheet';

/** How many players the list shows before the owner has to search. */
export const ADMIN_ROWS = 50;

/** The players to list for a search, newest first. An unknown player ID is offered as it is. */
export function findPlayers(players: Record<string, Player>, search: string): string[] {
  const wanted = search.trim().toLowerCase();
  const found = Object.keys(players)
    .filter((uid) => {
      const { name, code } = players[uid]!;
      return !wanted || name.toLowerCase().includes(wanted) || code.toLowerCase() === wanted || uid.toLowerCase() === wanted;
    })
    .sort((a, b) => players[b]!.at - players[a]!.at);
  // Somebody who posted a movie has an ID but maybe no profile, and must still be bannable.
  return found.length === 0 && /^[A-Za-z0-9]{20,40}$/.test(search.trim()) ? [search.trim()] : found;
}

export function showAdminPanel({ onClose }: HubSheetOptions): HubSheet {
  let stop = (): void => {};
  const sheet = openHubSheet('kane-admin', 'admin.title', () => {
    stop();
    onClose();
  });
  const status = el('p', SHEET_NOTE, t('social.loading'));
  status.setAttribute('role', 'status');
  const search = el('input', `${SHEET_INPUT} mt-3`);
  search.placeholder = t('admin.search');
  search.setAttribute('aria-label', t('admin.search'));
  search.autocomplete = 'off';
  const lists = el('div');
  sheet.content.append(search, status, lists);

  let me: string | null = null;
  let data: AdminData | null = null;

  const failed = (error?: unknown): void => {
    console.warn('[KANE] admin action failed', error);
    status.textContent = t('social.failed');
  };
  const act = (label: string, style: string, work: () => Promise<void>): HTMLButtonElement =>
    sheetButton(label, style, () => {
      status.textContent = '';
      return work().catch(failed);
    });

  const nameOf = (uid: string): string => data?.players[uid]?.name || t('social.noName');

  function banButton(uid: string): HTMLButtonElement[] {
    if (uid === me) return [];
    if (data?.bans[uid]?.on) return [act(t('admin.unban'), SHEET_PLAIN, () => setBan(uid, false))];
    return [
      act(t('admin.ban'), SHEET_DANGER, async () => {
        if (window.confirm(t('admin.confirmBan', { name: nameOf(uid) }))) await setBan(uid, true);
      }),
    ];
  }

  /** Not for the owner, who has every fighter already, nor for somebody who is banned. */
  function fightersButton(uid: string): HTMLButtonElement[] {
    if (uid === me || data?.bans[uid]?.on) return [];
    const has = data?.freeFighters[uid] === true;
    return [act(t(has ? 'admin.takeFighters' : 'admin.giveFighters'), `${SHEET_PLAIN} basis-full`, () => giveFighters(uid, !has))];
  }

  function playerRow(uid: string): HTMLElement {
    const player = data?.players[uid];
    const row = el('div', 'mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-white/6 px-3 py-2');
    row.dataset.uid = uid;
    const who = el('div', 'min-w-0 flex-1');
    who.append(
      el('div', 'truncate font-extrabold', nameOf(uid)),
      el('div', 'select-text truncate text-[11px] text-[#8fa7c2]', player ? player.code : uid),
    );
    row.append(avatarCanvas(player?.avatar ?? DEFAULT_AVATAR, 44), who, ...banButton(uid), ...fightersButton(uid));
    return row;
  }

  function render(): void {
    if (!data) return;
    const banned = Object.keys(data.bans).filter((uid) => data!.bans[uid]!.on);
    const found = findPlayers(data.players, search.value).filter((uid) => !data!.bans[uid]?.on);
    const ideas = data.ideas.map((idea) => {
      const box = el('div', 'mt-2 rounded-xl bg-white/6 px-3 py-2');
      const foot = el('div', 'mt-2 flex flex-wrap items-center gap-2');
      foot.append(
        el('span', 'flex-1 text-[12px] text-[#8fa7c2]', t('admin.from', { name: nameOf(idea.from) })),
        ...banButton(idea.from),
        act(t('admin.delete'), SHEET_PLAIN, () => removeIdea(idea.id)),
      );
      box.append(el('p', 'm-0 select-text wrap-anywhere text-sm', idea.text), foot);
      return box;
    });
    lists.replaceChildren(
      el('h3', SHEET_HEADING, t('admin.players', { n: Object.keys(data.players).length })),
      ...found.slice(0, ADMIN_ROWS).map(playerRow),
      ...(found.length === 0 ? [el('p', SHEET_NOTE, t('admin.noPlayers'))] : []),
      ...(found.length > ADMIN_ROWS ? [el('p', SHEET_NOTE, t('admin.more', { n: ADMIN_ROWS }))] : []),
      el('h3', SHEET_HEADING, t('admin.banned', { n: banned.length })),
      ...(banned.length ? banned.map(playerRow) : [el('p', SHEET_NOTE, t('admin.noBans'))]),
      el('h3', SHEET_HEADING, t('admin.ideas', { n: ideas.length })),
      ...(ideas.length ? ideas : [el('p', SHEET_NOTE, t('admin.noIdeas'))]),
    );
  }

  search.addEventListener('input', render);
  void currentUid().then((uid) => {
    if (!sheet.root.isConnected) return;
    me = uid;
    stop = watchAdminData((next) => {
      if (!data) status.textContent = '';
      data = next;
      render();
    }, failed);
  });
  return sheet;
}
