/**
 * Which game the address asks the picker to open (`?game=<id>`, where the short links in
 * firebase.json lead). The picker is created again every time a player comes back to it, so
 * the address counts only once per page load: otherwise "← Games" would send them straight
 * back into the same game. After that first read, GamePicker clears `?game=` from the URL
 * (see pickerUrl.ts) so a later refresh stays on the picker; a shared link still works on
 * a fresh page load.
 *
 * One refresh does go back into a game: a two-player Kane match that is still going
 * (rejoinStore) is rejoined, so the first read answers `kane` for it.
 */
import { loadRejoin } from '../../networking/rejoinStore';

/** Makes a reader that answers from the address on its first call and with null after that. */
export function createAutoStartReader(
  fallback: () => string | null = () => null,
): (search: string) => string | null {
  let used = false;
  return (search) => {
    if (used) return null;
    used = true;
    return new URLSearchParams(search).get('game') ?? fallback();
  };
}

/** The reader for this page load, shared by every visit to the picker. */
export const takeAutoStartGameId = createAutoStartReader(() => (loadRejoin() ? 'kane' : null));
