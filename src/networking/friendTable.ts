/**
 * How two friends' browsers reach each other in the small games. They meet in the two-player lobby, then
 * each writes its messages in order at `matches/<code>/cmd/<uid>/<n>` and keeps its presence mark. A game
 * that talks many times a second asks for a direct link too, from browser to browser.
 * What the messages say is the game's (chessFriend.ts, fightFriend.ts). This file loads the Firebase SDK.
 *
 * shortcut: a finished game's messages stay in the database, a few kilobytes each; clear them out if it ever fills up.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts, src/games/fighter-heroes/FighterHeroesScene.ts
 * Tested by: friendTable.test.ts
 */
import { onChildAdded, onChildChanged, ref, set, type Database } from 'firebase/database';
import { t, type MessageKey } from '../i18n';
import { currentUid, getPlayer } from '../social/social';
import { resolveIceServers } from './iceServers';
import { getLobbySession } from './lobbySingleton';
import { getMatchDatabase } from './matchDatabase';
import { announcePresence, watchPresence } from './matchPresence';
import { startWebrtcPeer } from './webrtcPeer';

export interface TableEvents {
  /** The friend is here. `host` is true for the player who invited. */
  seated(name: string, host: boolean): void;
  /** There is no table to sit at, and why. */
  failed(reason: MessageKey): void;
  /** What the friend sent, not checked yet. */
  message(raw: unknown): void;
  /** Whether the friend's browser is connected. */
  present(here: boolean): void;
}

export interface Table {
  /** In order, through the database, where it stays until the friend has it. */
  send(text: string): void;
  leave(): void;
}

export interface StreamTable extends Table {
  /**
   * For what is soon out of date, many times a second: by the direct link, or while there is none through
   * the database, where it takes the place of an older one. It may get lost, or arrive out of order.
   */
  stream(text: string): void;
  /** Whether the direct link is open. */
  isDirect(): boolean;
}

/** Where streamed messages go in the database, out of the way of the ones sent in order. */
const RING_AT = 1_000_000;
const RING_SIZE = 16;
/** Bytes waiting for the direct link. Above this it cannot keep up, and more would only make it later. */
const BACKED_UP = 20_000;

/** An invite sheet has opened a lobby and brought this player here. */
export const tableIsOpen = (): boolean => getLobbySession().peek().code !== null;

/** Joins the friend's lobby under `code`, or with null waits in the one this player opened. `direct` asks for a direct link. */
export function sitDown(code: string | null, events: TableEvents, direct = false): StreamTable {
  const lobby = getLobbySession();
  const stops: (() => void)[] = [];
  let left = false;
  let write: ((n: number, text: string) => void) | null = null;
  let sent = 0;
  let streamed = 0;
  let link: RTCDataChannel | null = null;

  const openLink = async (db: Database, at: string, uid: string, peerUid: string, role: 'host' | 'guest'): Promise<void> => {
    try {
      const iceServers = await resolveIceServers();
      if (left) return;
      // Every lobby has a code of its own, so nothing older can be taken for this link.
      const peer = startWebrtcPeer({ db, code: at, role, uid, peerUid, sessionId: at, iceServers });
      stops.push(() => peer.close());
      const channel = await peer.whenOpen;
      channel.addEventListener('message', (event: MessageEvent) => events.message(event.data));
      peer.onLost(() => (link = null));
      link = channel;
    } catch (error) {
      if (!left) console.warn('[KANE] no direct link to the friend; the database carries the game', error);
    }
  };

  const open = async (at: string, friend: string, host: boolean): Promise<void> => {
    stopFollowing();
    lobby.release(); // it is full, so nobody else gets in
    const db = getMatchDatabase();
    const [me, player] = await Promise.all([currentUid(), getPlayer(friend).catch(() => null)]);
    if (left) return;
    if (!db || !me) return events.failed('lobby.reason.offline');
    const path = `matches/${at}/cmd`;
    write = (n, text) => {
      set(ref(db, `${path}/${me}/${n}`), text).catch((error: unknown) => console.warn('[KANE] message to a friend failed', error));
    };
    events.seated(player?.name || t('social.noName'), host);
    stops.push(
      announcePresence(db, at, me).stop,
      watchPresence(db, at, friend, (presence) => events.present(presence !== 'missing')),
      onChildAdded(ref(db, `${path}/${friend}`), (snap) => events.message(snap.val())),
      onChildChanged(ref(db, `${path}/${friend}`), (snap) => events.message(snap.val())),
    );
    if (direct) void openLink(db, at, me, friend, host ? 'host' : 'guest');
  };
  const follow = (): void => {
    const { status, code: at, peerUid, reason } = lobby.peek();
    if (at && peerUid) return void open(at, peerUid, status === 'hosted');
    if (at) return;
    stopFollowing();
    events.failed((reason ?? 'lobby.reason.failed') as MessageKey);
  };
  const stopFollowing = lobby.subscribe(follow);
  if (code) void lobby.join(code);
  else queueMicrotask(() => !left && follow());

  return {
    send: (text) => write?.(sent++, text),
    stream: (text) => {
      if (link?.readyState !== 'open') write?.(RING_AT + (streamed++ % RING_SIZE), text);
      else if (link.bufferedAmount < BACKED_UP) link.send(text);
    },
    isDirect: () => link?.readyState === 'open',
    leave: () => {
      left = true;
      stopFollowing();
      for (const stop of stops) stop();
      void lobby.leave();
    },
  };
}
