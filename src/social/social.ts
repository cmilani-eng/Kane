/**
 * Player profiles, friends, bans and the suggestion box, on the Realtime Database.
 * database.rules.json decides who may do what; nothing here is trusted to. docs/players.md has
 * the paths. This file loads the Firebase SDK, so the picker only imports it on demand.
 *
 * Called by: accountWatch.ts, ../presentation/ui/{profilePanel,invitePanel,ideasPanel,adminPanel,lobbyRoom}.ts
 * Tested by: social.test.ts, rules-tests/players.rules.test.ts
 */
import {
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type DatabaseReference,
} from 'firebase/database';
import { getFirebaseAuth, isFirebaseSdkReady } from '../firebase/app';
import { signInAsGuest } from '../firebase/auth';
import { cleanLine } from '../games/movie-animator/movieWords';
import { newLobbyCode } from '../networking/lobbyStore';
import { getMatchDatabase } from '../networking/matchDatabase';
import { DEFAULT_AVATAR } from './avatar';

/** database.rules.json holds the same two numbers. */
export const NAME_MAX = 20;
export const IDEA_MAX = 500;

export interface Player {
  /** Empty when the stored name does not pass the word filter: the reader shows a stand-in. */
  name: string;
  avatar: string;
  /** What a friend types to find this player. */
  code: string;
  /** When the profile was last saved. */
  at: number;
}

export type FriendState = 'asked' | 'yes' | 'no';
export interface Ban {
  on: boolean;
  at: number;
}
export interface Idea {
  id: string;
  text: string;
  from: string;
  at: number;
}
/** A place in the lobby room, 0 to 1 each way. */
export interface Spot {
  x: number;
  y: number;
}

/** A typed name made fit to show to other players, or null when it is empty, rude or a contact detail. */
export function cleanName(raw: unknown): string | null {
  return typeof raw === 'string' ? cleanLine(raw.trim().slice(0, NAME_MAX)) : null;
}

/** A stored profile, checked again here: a record can be written without going through this site's form. */
export function readPlayer(raw: unknown): Player | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, avatar, code, at } = raw as Record<string, unknown>;
  return {
    name: cleanName(name) ?? '',
    avatar: typeof avatar === 'string' ? avatar : DEFAULT_AVATAR,
    code: typeof code === 'string' ? code : '',
    at: typeof at === 'number' ? at : 0,
  };
}

export function socialReady(): boolean {
  return isFirebaseSdkReady() && getMatchDatabase() !== null;
}

function at(path: string) {
  const db = getMatchDatabase();
  if (!db) throw new Error('Firebase is not configured');
  return ref(db, path);
}

/** The signed-in player's id, or null. Never signs anybody in. */
export async function currentUid(): Promise<string | null> {
  const auth = getFirebaseAuth();
  await auth?.authStateReady();
  return auth?.currentUser?.uid ?? null;
}

const uidOrGuest = async (): Promise<string> => (await currentUid()) ?? (await signInAsGuest()).uid;

// ---------------------------------------------------------------- profiles

export async function getPlayer(uid: string): Promise<Player | null> {
  return readPlayer((await get(at(`players/${uid}`))).val());
}

export function watchPlayer(uid: string, onChange: (player: Player | null) => void): () => void {
  return onValue(at(`players/${uid}`), (snap) => onChange(readPlayer(snap.val())));
}

/** Saves the profile, making a guest account first when nobody is signed in. `name` must be clean. */
export async function savePlayer(name: string, avatar: string): Promise<string> {
  const uid = await uidOrGuest();
  let code = (await getPlayer(uid))?.code;
  if (!code) {
    code = newLobbyCode();
    await set(at(`friendCodes/${code}`), uid); // the rules refuse a code somebody already has
  }
  await set(at(`players/${uid}`), { name, avatar, code, at: serverTimestamp() });
  return uid;
}

// ---------------------------------------------------------------- friends
// friends/A/B is what B is to A. B may write 'asked' there; both sides become 'yes' when A accepts.
// 'no' stays, so a refused player cannot ask again and again.

export function watchFriends(uid: string, onChange: (friends: Record<string, FriendState>) => void): () => void {
  return onValue(at(`friends/${uid}`), (snap) => onChange((snap.val() as Record<string, FriendState> | null) ?? {}));
}

export async function findByCode(code: string): Promise<string | null> {
  return ((await get(at(`friendCodes/${code}`))).val() as string | null) ?? null;
}

export function acceptFriend(me: string, them: string): Promise<void> {
  return update(at('friends'), { [`${me}/${them}`]: 'yes', [`${them}/${me}`]: 'yes' });
}

/** Asks to be friends, or accepts when they asked first. Rejects if already asked, or refused. */
export async function askFriend(me: string, them: string): Promise<void> {
  const mine = (await get(at(`friends/${me}/${them}`))).val() as FriendState | null;
  if (mine === 'yes') return;
  await (mine === 'asked' ? acceptFriend(me, them) : set(at(`friends/${them}/${me}`), 'asked'));
}

export function refuseFriend(me: string, them: string): Promise<void> {
  return set(at(`friends/${me}/${them}`), 'no');
}

export function removeFriend(me: string, them: string): Promise<void> {
  return update(at('friends'), { [`${me}/${them}`]: null, [`${them}/${me}`]: null });
}

// ---------------------------------------------------------------- who is online

/**
 * Shows this player as online to their friends until the page closes. Every page, and every
 * reconnection, has an entry of its own: closing one of two tabs leaves the player online, and a
 * dropped connection the database notices late cannot clear the entry of the new one.
 */
export function goOnline(uid: string): () => void {
  let mine: DatabaseReference | null = null;
  const stop = onValue(at('.info/connected'), (snap) => {
    if (snap.val() !== true) return;
    mine = push(at(`online/${uid}`));
    onDisconnect(mine).remove().catch(() => undefined);
    set(mine, true).catch((error: unknown) => console.warn('[KANE] could not show as online', error));
  });
  return () => {
    stop();
    if (mine) remove(mine).catch(() => undefined);
  };
}

/** Only the player and their friends may read this. */
export function watchOnline(uid: string, onChange: (online: boolean) => void): () => void {
  return onValue(at(`online/${uid}`), (snap) => onChange(snap.exists()), () => onChange(false));
}

// ---------------------------------------------------------------- invites to games
// invites/A/B is the game B invites A to, so a friend has one invite open at a time.

export interface Invite {
  /** A game's id in GAME_REGISTRY. */
  game: string;
  /** The lobby to meet in, for a game two players share. */
  code?: string;
}

/** Rejects unless they are friends. The invite goes when it is answered, or when this page closes. */
export async function sendInvite(me: string, them: string, invite: Invite): Promise<void> {
  const theirs = at(`invites/${them}/${me}`);
  await set(theirs, invite);
  onDisconnect(theirs).remove().catch(() => undefined);
}

export function watchInvites(uid: string, onChange: (invites: Record<string, Invite>) => void): () => void {
  return onValue(
    at(`invites/${uid}`),
    (snap) => onChange((snap.val() as Record<string, Invite> | null) ?? {}),
    () => undefined,
  );
}

export function removeInvite(me: string, from: string): Promise<void> {
  return remove(at(`invites/${me}/${from}`));
}

// ---------------------------------------------------------------- suggestions

/**
 * Sends a suggestion to the owner. False when the text is empty, rude or holds a contact detail.
 * shortcut: nothing limits how many one player sends; the owner can ban them. Add a limit if it is abused.
 */
export async function sendIdea(raw: string): Promise<boolean> {
  const text = cleanLine(raw.slice(0, IDEA_MAX));
  if (!text) return false;
  await push(at('ideas'), { text, from: await uidOrGuest(), at: serverTimestamp() });
  return true;
}

// ---------------------------------------------------------------- owner only (the rules check)

/** The site owner's accounts are listed under `movieOwners`; the Movie Animator reads the same list. */
export function watchOwner(uid: string, onChange: (owner: boolean) => void): () => void {
  return onValue(at(`movieOwners/${uid}`), (snap) => onChange(snap.val() === true), () => onChange(false));
}

export interface AdminData {
  players: Record<string, Player>;
  bans: Record<string, Ban>;
  /** Who has every Fighter Heroes fighter free. */
  freeFighters: Record<string, true>;
  ideas: Idea[];
}

/** shortcut: reads every profile at once; page it when there are more than a few thousand players. */
export function watchAdminData(onChange: (data: AdminData) => void, onError: () => void): () => void {
  const data: AdminData = { players: {}, bans: {}, freeFighters: {}, ideas: [] };
  const waiting = new Set(['players', 'bans', 'ideas']);
  const watch = (path: string, take: (value: Record<string, unknown>) => void, failed = onError): (() => void) =>
    onValue(
      at(path),
      (snap) => {
        take((snap.val() as Record<string, unknown> | null) ?? {});
        waiting.delete(path);
        if (waiting.size === 0) onChange(data);
      },
      failed,
    );
  const stops = [
    watch('players', (all) => {
      data.players = Object.fromEntries(Object.entries(all).flatMap(([uid, raw]) => {
        const player = readPlayer(raw);
        return player ? [[uid, player]] : [];
      }));
    }),
    watch('bans', (all) => {
      data.bans = all as Record<string, Ban>;
    }),
    // Not waited for: until the rules that know this list are published it is refused, and the rest must still show.
    watch('freeFighters', (all) => {
      data.freeFighters = all as Record<string, true>;
    }, () => undefined),
    watch('ideas', (all) => {
      data.ideas = Object.entries(all)
        .map(([id, idea]) => ({ id, ...(idea as Omit<Idea, 'id'>) }))
        .sort((a, b) => b.at - a.at);
    }),
  ];
  return () => stops.forEach((stop) => stop());
}

/** Bans a player until this is called again with `on` false. */
export function setBan(uid: string, on: boolean): Promise<void> {
  return set(at(`bans/${uid}`), { on, at: serverTimestamp() });
}

/** Gives a player every Fighter Heroes fighter free, or takes that back. */
export function giveFighters(uid: string, on: boolean): Promise<void> {
  return set(at(`freeFighters/${uid}`), on || null);
}

export function removeIdea(id: string): Promise<void> {
  return remove(at(`ideas/${id}`));
}

/** Whether the owner gave this player every Fighter Heroes fighter free. */
export function watchFreeFighters(uid: string, onChange: (free: boolean) => void): () => void {
  return onValue(at(`freeFighters/${uid}`), (snap) => onChange(snap.val() === true), () => onChange(false));
}

// ---------------------------------------------------------------- my own ban

/** `null`: never banned, or already told they are back. `on: false`: let back in, not told yet. */
export function watchMyBan(uid: string, onChange: (ban: Ban | null) => void): () => void {
  return onValue(at(`bans/${uid}`), (snap) => onChange(snap.val() as Ban | null), () => undefined);
}

/** The player has read that they are back; the rules allow this only once the ban is off. */
export function clearMyBan(uid: string): Promise<void> {
  return remove(at(`bans/${uid}`));
}

// ---------------------------------------------------------------- walking about in a lobby

/** Joins the lobby's room. `onSpots` gets where everybody is heading, this player included. */
export function joinRoom(code: string, uid: string, start: Spot, onSpots: (spots: Record<string, Spot>) => void) {
  const mine = at(`matches/${code}/walk/${uid}`);
  let last = start;
  const send = (): void => {
    set(mine, last).catch((error: unknown) => console.warn('[KANE] lobby walk write failed', error));
  };
  const stops = [
    // The database clears the spot when this connection drops, so put it back on every (re)connection.
    onValue(at('.info/connected'), (snap) => {
      if (snap.val() !== true) return;
      void onDisconnect(mine).remove();
      send();
    }),
    onValue(at(`matches/${code}/walk`), (snap) => onSpots((snap.val() as Record<string, Spot> | null) ?? {}), () => undefined),
  ];
  return {
    walkTo(spot: Spot): void {
      last = spot;
      send();
    },
    leave(): void {
      stops.forEach((stop) => stop());
      void onDisconnect(mine).cancel();
      remove(mine).catch(() => undefined);
    },
  };
}
