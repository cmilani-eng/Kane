/**
 * Chess Masters — how two friends' browsers reach each other. They meet in the two-player lobby, then
 * each writes its messages in order at `matches/<code>/cmd/<uid>/<n>` and keeps its presence mark.
 * What the messages say is chessFriend.ts's. This file loads the Firebase SDK.
 *
 * shortcut: a finished game's moves stay in the database, a few kilobytes each; clear them out if it ever fills up.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 */
import { onChildAdded, ref, set } from 'firebase/database';
import { t, type MessageKey } from '../../i18n';
import { getLobbySession } from '../../networking/lobbySingleton';
import { getMatchDatabase } from '../../networking/matchDatabase';
import { announcePresence, watchPresence } from '../../networking/matchPresence';
import { currentUid, getPlayer } from '../../social/social';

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
  send(text: string): void;
  leave(): void;
}

/** An invite sheet has opened a lobby and brought this player here. */
export const tableIsOpen = (): boolean => getLobbySession().peek().code !== null;

/** Joins the friend's lobby under `code`, or with null waits in the one this player opened. */
export function sitDown(code: string | null, events: TableEvents): Table {
  const lobby = getLobbySession();
  const stops: (() => void)[] = [];
  let left = false;
  let write: ((text: string) => void) | null = null;

  const open = async (at: string, friend: string, host: boolean): Promise<void> => {
    stopFollowing();
    lobby.release(); // it is full, so nobody else gets in
    const db = getMatchDatabase();
    const [me, player] = await Promise.all([currentUid(), getPlayer(friend).catch(() => null)]);
    if (left) return;
    if (!db || !me) return events.failed('lobby.reason.offline');
    const path = `matches/${at}/cmd`;
    let n = 0;
    write = (text) => {
      set(ref(db, `${path}/${me}/${n++}`), text).catch((error: unknown) => console.warn('[KANE] chess write failed', error));
    };
    events.seated(player?.name || t('social.noName'), host);
    stops.push(
      announcePresence(db, at, me).stop,
      watchPresence(db, at, friend, (presence) => events.present(presence !== 'missing')),
      onChildAdded(ref(db, `${path}/${friend}`), (snap) => events.message(snap.val())),
    );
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
    send: (text) => write?.(text),
    leave: () => {
      left = true;
      stopFollowing();
      for (const stop of stops) stop();
      void lobby.leave();
    },
  };
}
