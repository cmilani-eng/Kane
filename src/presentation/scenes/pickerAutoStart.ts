/**
 * Which game the address asks the picker to open (`?game=<id>`, where the short links in
 * firebase.json lead). The picker is created again every time a player comes back to it, so
 * the address counts only once per page load: otherwise "← Games" would send them straight
 * back into the same game. After that first read, GamePicker clears `?game=` from the URL
 * (see pickerUrl.ts) so a later refresh stays on the picker; a shared link still works on
 * a fresh page load.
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
