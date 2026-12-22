/**
 * Who is in a two-player match right now. Each player marks themselves at
 * `matches/{code}/presence/{uid}` while the battle runs. The database clears the mark when
 * that player's connection drops, and a hidden tab or open pause menu marks itself `away`.
 * A paused battle stops; a hidden one keeps running where the browser allows it. Both players read the other's mark to tell
 * "still joining", "in the background" and "left".
 */
import { onDisconnect, onValue, ref, set, type Database } from 'firebase/database';

export type PeerPresence = 'missing' | 'here' | 'away';

export interface MatchPresenceHandle {
  /** Clears the mark and stops listening for tab visibility. */
  stop: () => void;
  /**
   * Pause menu open/closed. While paused the player is `away` so the friend sees a clear
   * reason instead of a silent lockstep stall.
   */
  setMenuPaused: (paused: boolean) => void;
}

/** Reads a presence value. Anything other than `here` or `away` means the player is not in the match. */
export function peerPresenceOf(value: unknown): PeerPresence {
  return value === 'here' || value === 'away' ? value : 'missing';
}

/** Marks `uid` as in the match and keeps the mark current. Returns controls to leave or pause. */
export function announcePresence(db: Database, code: string, uid: string): MatchPresenceHandle {
  const mine = ref(db, `matches/${code}/presence/${uid}`);
  let menuPaused = false;
  const mark = (value: 'here' | 'away' | null): void => {
    set(mine, value).catch((error: unknown) => {
      console.warn(`[KANE] presence write failed at matches/${code}/presence/${uid}`, error);
    });
  };
  const current = (): 'here' | 'away' =>
    menuPaused || document.visibilityState === 'hidden' ? 'away' : 'here';
  const onVisibility = (): void => mark(current());
  let stopped = false;
  // The database removes the mark when this connection drops, and does not put it back
  // when the connection returns. So the mark is written again on every (re)connection;
  // otherwise one network blip would show this player as gone for the rest of the match.
  const stopConnected = onValue(ref(db, '.info/connected'), (snap) => {
    if (stopped || snap.val() !== true) return;
    void onDisconnect(mine).remove();
    mark(current());
  });
  mark(current());
  void onDisconnect(mine).remove();
  document.addEventListener('visibilitychange', onVisibility);
  return {
    stop: () => {
      stopped = true;
      stopConnected();
      document.removeEventListener('visibilitychange', onVisibility);
      void onDisconnect(mine).cancel();
      mark(null);
    },
    setMenuPaused: (paused: boolean) => {
      menuPaused = paused;
      mark(current());
    },
  };
}

/** Calls `onChange` whenever the friend's presence changes. Returns the stop function. */
export function watchPresence(
  db: Database,
  code: string,
  peerUid: string,
  onChange: (presence: PeerPresence) => void,
): () => void {
  return onValue(ref(db, `matches/${code}/presence/${peerUid}`), (snap) => {
    onChange(peerPresenceOf(snap.val()));
  });
}
