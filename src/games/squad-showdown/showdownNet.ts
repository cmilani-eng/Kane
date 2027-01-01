/**
 * Squad Showdown — a room of up to ten friends on the Realtime Database, under `showdown/<code>`:
 * `meta` (the host's: mode, map, lobby or match, match number), `p/<uid>` (each player's name, team and
 * weapon), `s/<uid>` (where each player's fighter is) and `shots` (every pull of a trigger).
 * database.rules.json decides who may write what. This file loads the Firebase SDK, so the registry
 * imports it on demand.
 *
 * shortcut: everything goes through the database, about ten small writes a second from each player; fine for friends, a public game would want a direct link between browsers like Kane's.
 *
 * Called by: ShowdownScene.ts, showdownLobby.ts, ../registry.ts (the picker's invite sheet)
 * Tested by: showdownNet.test.ts, rules-tests/showdown.rules.test.ts
 */
import {
  child,
  get,
  onChildAdded,
  onChildChanged,
  onDisconnect,
  onValue,
  orderByKey,
  push,
  query,
  ref,
  remove,
  set,
  startAt,
  update,
} from 'firebase/database';
import { isFirebaseSdkReady } from '../../firebase/app';
import { signInAsGuest } from '../../firebase/auth';
import { newLobbyCode } from '../../networking/lobbyStore';
import { getMatchDatabase } from '../../networking/matchDatabase';
import { currentUid, getPlayer } from '../../social/social';
import { MAX_PLAYERS, pickTeam, readRoom, type MapId, type ModeId, type Room, type RoomPlayer, type SideId, type WeaponId } from './showdownRules';

export type JoinError = 'offline' | 'missing' | 'full';

export interface RoomEvents {
  /** The room now and after each change. Null once the host has closed it. */
  room(room: Room | null): void;
  /** Another player's fighter moved, or a trigger was pulled (this player's own included). Not checked yet. */
  state(uid: string, text: unknown): void;
  fire(uid: string, text: unknown): void;
}

export interface RoomSession {
  readonly code: string;
  readonly uid: string;
  /** The room as it was when this player walked in. */
  readonly first: Room;
  setMe(me: RoomPlayer): void;
  /** The host's: the mode, the map, or a match starting (`play`, with the next round) and ending (`lobby`). */
  setMeta(patch: Partial<Pick<Room, 'mode' | 'map' | 'state' | 'round'>>): void;
  sendState(text: string): void;
  sendFire(text: string): void;
  leave(): void;
}

const quiet = (error: unknown): void => console.warn('[KANE] showdown write failed', error);

function roomRef(code: string) {
  const db = isFirebaseSdkReady() ? getMatchDatabase() : null;
  return db ? ref(db, `showdown/${code}`) : null;
}
const myUid = async (): Promise<string> => (await currentUid()) ?? (await signInAsGuest()).uid;

/** The room the picker's invite sheet opened just before it started this game. */
let pending: { code: string; at: number } | null = null;
/** Null after half a minute: the invite sheet was closed and the game opened some other time. */
export function takePendingRoom(): string | null {
  const room = pending;
  pending = null;
  return room && Date.now() - room.at < 30_000 ? room.code : null;
}

/** Opens a room this player hosts and returns its code. Throws when the online service is not there. */
export async function hostRoom(mode: ModeId = '1v1', map: MapId = 'arena'): Promise<string> {
  const code = newLobbyCode();
  const base = roomRef(code);
  if (!base) throw new Error('Firebase is not configured');
  await set(child(base, 'meta'), { host: await myUid(), mode, map, state: 'lobby', round: 0 });
  // The room goes with its host, even if the page closes before the game opens.
  void onDisconnect(base).remove().catch(quiet);
  pending = { code, at: Date.now() };
  return code;
}

/** Takes a seat in the room and starts listening. The team is the first with a free seat. */
export async function joinRoom(
  code: string,
  w: WeaponId,
  events: RoomEvents,
  s: SideId = 'grenade',
): Promise<RoomSession | JoinError> {
  const base = roomRef(code);
  if (!base) return 'offline';
  const uid = await myUid();
  // Read here, not from getFaces(): on a page just opened from an invite the faces have not arrived yet.
  const n = (await getPlayer(uid).catch(() => null))?.name ?? '';
  let meta: unknown = (await get(child(base, 'meta'))).val();
  let players: unknown = (await get(child(base, 'p'))).val();
  const room = readRoom(meta, players);
  if (!room) return 'missing';
  const seated = room.p[uid];
  if (!seated && Object.keys(room.p).length >= MAX_PLAYERS) return 'full';
  const mine = child(base, `p/${uid}`);
  const state = child(base, `s/${uid}`);
  const shots = child(base, 'shots');
  const host = room.host === uid;
  await set(mine, { n, w, s, t: seated?.t ?? pickTeam(room.mode, Object.values(room.p).map((seat) => seat.t)) });
  if (!host) for (const node of [mine, state]) void onDisconnect(node).remove().catch(quiet);

  const tell = (): void => events.room(readRoom(meta, players));
  const stops = [
    onValue(child(base, 'meta'), (snap) => {
      meta = snap.val();
      tell();
    }),
    onValue(child(base, 'p'), (snap) => {
      players = snap.val();
      tell();
    }),
    onChildAdded(child(base, 's'), (snap) => events.state(snap.key!, snap.val())),
    onChildChanged(child(base, 's'), (snap) => events.state(snap.key!, snap.val())),
    // Only shots from now on: a new key sorts after every shot already there.
    onChildAdded(query(shots, orderByKey(), startAt(push(shots).key!)), (snap) => {
      const { u, d } = (snap.val() ?? {}) as { u?: unknown; d?: unknown };
      if (typeof u === 'string') events.fire(u, d);
    }),
  ];

  return {
    code,
    uid,
    first: room,
    setMe: (next) => void set(mine, next).catch(quiet),
    setMeta: (patch) => {
      const changes: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(patch)) changes[`meta/${key}`] = value;
      // Old shots and places go when a match starts or ends, so a room never fills up.
      if (patch.state) Object.assign(changes, { shots: null, s: null });
      void update(base, changes).catch(quiet);
    },
    sendState: (text) => void set(state, text).catch(quiet),
    sendFire: (text) => void set(push(shots), { u: uid, d: text }).catch(quiet),
    leave: () => {
      for (const stop of stops) stop();
      if (host) {
        void onDisconnect(base).cancel().catch(quiet);
        void remove(base).catch(quiet);
      } else {
        for (const node of [mine, state]) void remove(node).catch(quiet);
      }
    },
  };
}
