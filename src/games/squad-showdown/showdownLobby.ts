/**
 * Squad Showdown — the room where friends meet before a match: the code and link to share, the
 * team sizes and the map (the host's choices), who is on which team, friends to invite, and the host's start key.
 * Closing the sheet leaves the room.
 *
 * Called by: ShowdownScene.ts
 */
import { t, type MessageKey } from '../../i18n';
import {
  el,
  openHubSheet,
  SHEET_DANGER,
  SHEET_HEADING,
  SHEET_NOTE,
  SHEET_PLAIN,
  SHEET_PRIMARY,
  sheetButton,
} from '../../presentation/ui/hubSheet';
import { getFaces } from '../../social/faces';
import { cleanName, sendInvite } from '../../social/social';
import type { RoomSession } from './showdownNet';
import { MAP_IDS, MODE_IDS, SIDES, SIDE_IDS, WEAPON_IDS, teamSizes, teamsFit, type MapId, type Room, type SideId, type Team, type WeaponId } from './showdownRules';

export const GAME_ID = 'squad-showdown';
export const WEAPON_ICONS: Record<WeaponId, string> = { sword: '⚔️', sniper: '🎯', slingshot: '🪨', rpg: '🚀', minigun: '💥' };
export const WEAPON_NAMES: Record<WeaponId, MessageKey> = {
  sword: 'showdown.weapon.sword',
  sniper: 'showdown.weapon.sniper',
  slingshot: 'showdown.weapon.slingshot',
  rpg: 'showdown.weapon.rpg',
  minigun: 'showdown.weapon.minigun',
};
export const SIDE_ICONS: Record<SideId, string> = { grenade: '💣', smoke: '💨', katana: '🗡️' };
export const SIDE_NAMES: Record<SideId, MessageKey> = { grenade: 'showdown.side.grenade', smoke: 'showdown.side.smoke', katana: 'showdown.side.katana' };
/** A side weapon as a key shows it: its picture, its name, and how many there are of it. */
export const sideLabel = (side: SideId, gap = ' '): string => `${SIDE_ICONS[side]}${gap}${t(SIDE_NAMES[side])} ×${SIDES[side].count}`;
export const MAP_ICONS: Record<MapId, string> = { arena: '🏟️', backrooms: '🚪', ship: '🚢', skyscraper: '🏙️', castle: '🏰' };
export const MAP_NAMES: Record<MapId, MessageKey> = {
  arena: 'showdown.map.arena',
  backrooms: 'showdown.map.backrooms',
  ship: 'showdown.map.ship',
  skyscraper: 'showdown.map.skyscraper',
  castle: 'showdown.map.castle',
};
/** What is different on each map, in a line. */
export const MAP_PERKS: Record<MapId, MessageKey> = {
  arena: 'showdown.perk.arena',
  backrooms: 'showdown.perk.backrooms',
  ship: 'showdown.perk.ship',
  skyscraper: 'showdown.perk.skyscraper',
  castle: 'showdown.perk.castle',
};
/** A name another player typed, made fit to show. */
export const shownName = (name: string): string => cleanName(name) || t('social.noName');

const TEAM_KEYS: readonly MessageKey[] = ['showdown.lobby.blue', 'showdown.lobby.red'];
const TEAM_BOX = ['border-[#5aa9ff]', 'border-[#ff6b76]'];
const PICKED = 'aria-pressed:outline-2 aria-pressed:outline-[#ffe28a]';

export interface Lobby {
  show(room: Room): void;
  /** Takes the sheet away without leaving the room: the match is starting. */
  close(): void;
}

export function openLobby(session: RoomSession, onLeave: () => void): Lobby {
  let staying = false;
  let last: Room | null = null;
  // Friends come and go while the sheet is open.
  let drawn = getFaces();
  const timer = window.setInterval(() => drawn !== getFaces() && last && show(last), 500);
  const sheet = openHubSheet('showdown-lobby', 'showdown.lobby.title', () => {
    window.clearInterval(timer);
    if (!staying) onLeave();
  });
  const status = el('p', `${SHEET_NOTE} min-h-5`);
  status.setAttribute('role', 'status');
  const body = el('div');
  sheet.content.append(body, status);
  const say = (text: string): void => {
    status.textContent = text;
  };

  const pick = (label: string, on: boolean, enabled: boolean, onClick: () => void): HTMLButtonElement => {
    const button = sheetButton(label, `${SHEET_PLAIN} ${PICKED}`, onClick);
    button.setAttribute('aria-pressed', String(on));
    button.disabled = !enabled;
    return button;
  };
  const row = (...children: HTMLElement[]): HTMLElement => {
    const box = el('div', 'flex flex-wrap gap-2');
    box.append(...children);
    return box;
  };

  async function copyLink(): Promise<void> {
    const link = `${window.location.origin}/?game=${GAME_ID}&join=${session.code}`;
    await navigator.clipboard?.writeText(link).then(() => say(t('showdown.lobby.copied')), () => say(link));
  }

  async function invite(uid: string, name: string): Promise<void> {
    try {
      await sendInvite(session.uid, uid, { game: GAME_ID, code: session.code });
      say(t('invite.sent', { name }));
    } catch (error) {
      console.warn('[KANE] invite did not send', error);
      say(t('social.failed'));
    }
  }

  function show(room: Room): void {
    last = room;
    drawn = getFaces();
    const me = room.p[session.uid];
    if (!me) return;
    const host = room.host === session.uid;
    const sizes = teamSizes(room.mode);
    const seats = Object.entries(room.p);
    const teams = ([0, 1] as const).map((team) => {
      const mates = seats.filter(([, seat]) => seat.t === team);
      const box = el('div', `min-w-36 flex-1 rounded-xl border-2 bg-white/5 p-2 ${TEAM_BOX[team]}`);
      box.append(el('h3', 'm-0 mb-1 text-sm font-black', t(TEAM_KEYS[team]!, { n: mates.length, max: sizes[team] })));
      for (const [uid, seat] of mates) {
        const you = uid === session.uid ? ` (${t('lobby.you')})` : '';
        box.append(el('p', 'm-0 truncate text-sm font-extrabold', `${WEAPON_ICONS[seat.w]} ${shownName(seat.n)}${you}${uid === room.host ? ' ★' : ''}`));
      }
      return box;
    });
    const friends = drawn.filter((face) => !face.me && face.online && !room.p[face.uid]);
    const ready = teamsFit(room.mode, seats.map(([, seat]) => seat.t));
    const start = sheetButton(t('showdown.lobby.start'), SHEET_PRIMARY, () =>
      session.setMeta({ state: 'play', round: room.round + 1 }),
    );
    start.disabled = !ready;
    const note =
      room.state === 'play'
        ? 'showdown.lobby.late'
        : !ready
          ? 'showdown.lobby.need'
          : host
            ? 'showdown.lobby.ready'
            : 'showdown.lobby.waitHost';

    const focused = [...body.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    body.replaceChildren(
      row(
        el('p', 'm-0 mr-auto self-center text-lg font-black tracking-widest text-[#ffe28a]', t('showdown.lobby.code', { code: session.code })),
        sheetButton(t('showdown.lobby.copy'), SHEET_PLAIN, copyLink),
      ),
      el('h3', SHEET_HEADING, t(host ? 'showdown.teams' : 'showdown.lobby.hostPicks')),
      row(...MODE_IDS.map((mode) => pick(mode, mode === room.mode, host && room.state === 'lobby', () => session.setMeta({ mode })))),
      el('h3', SHEET_HEADING, t(host ? 'showdown.map' : 'showdown.lobby.hostMap')),
      row(...MAP_IDS.map((map) => pick(`${MAP_ICONS[map]} ${t(MAP_NAMES[map])}`, map === room.map, host && room.state === 'lobby', () => session.setMeta({ map })))),
      el('p', `${SHEET_NOTE} mt-1`, `✨ ${t(MAP_PERKS[room.map])}`),
      el('h3', SHEET_HEADING, t('showdown.pickWeapon')),
      row(
        ...WEAPON_IDS.map((w) =>
          pick(`${WEAPON_ICONS[w]} ${t(WEAPON_NAMES[w])}`, w === me.w, true, () => session.setMe({ ...me, w })),
        ),
      ),
      el('h3', SHEET_HEADING, t('showdown.side')),
      row(...SIDE_IDS.map((s) => pick(sideLabel(s), s === me.s, true, () => session.setMe({ ...me, s })))),
      el('div', 'h-4'),
      row(...teams),
      row(
        sheetButton(t('showdown.lobby.switch'), `${SHEET_PLAIN} mt-2`, () => session.setMe({ ...me, t: (1 - me.t) as Team })),
        sheetButton(t('lobby.leave'), `${SHEET_DANGER} mt-2`, () => sheet.close()),
      ),
      ...(friends.length > 0
        ? [
            el('h3', SHEET_HEADING, t('showdown.lobby.invite')),
            row(...friends.map((face) => sheetButton(t('lobby.invite', { name: face.name || t('social.noName') }), SHEET_PLAIN, () => invite(face.uid, face.name || t('social.noName'))))),
          ]
        : []),
      el('p', `${SHEET_NOTE} mt-4`, t(note, { a: sizes[0], b: sizes[1] })),
      ...(host && room.state === 'lobby' ? [start] : []),
    );
    // The sheet was just redrawn: the key that was pressed keeps the focus.
    if (focused >= 0) body.querySelectorAll('button')[focused]?.focus();
  }

  return {
    show,
    close: () => {
      staying = true;
      sheet.close();
    },
  };
}
