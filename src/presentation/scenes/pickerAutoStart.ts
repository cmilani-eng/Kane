/**
 * Which game the address asks the picker to open (`?game=<id>`, where the short links in
 * firebase.json lead). The picker is created again every time a player comes back to it, so
 * the address counts only once per page load: otherwise "← Games" would send them straight
 * back into the same game. The address is left as it is, so a reload or a shared link still
 * opens the game.
 */

/** Makes a reader that answers from the address on its first call and with null after that. */
export function createAutoStartReader(): (search: string) => string | null {
  let used = false;
  return (search) => {
    if (used) return null;
    used = true;
    return new URLSearchParams(search).get('game');
  };
}

/** The reader for this page load, shared by every visit to the picker. */
export const takeAutoStartGameId = createAutoStartReader();
