/**
 * The profile pictures at the top of the picker: this player's and their friends'.
 * accountWatch.ts keeps the list; it is kept free of Firebase so the picker can read it.
 *
 * Tested by: faces.test.ts
 */
export interface Face {
  uid: string;
  me: boolean;
  /** Empty when there is no name fit to show. */
  name: string;
  online: boolean;
  avatar: string;
  /** The avatar, drawn already: the picker does not load the code that draws one. */
  picture: HTMLCanvasElement;
}

let faces: readonly Face[] = [];

/** The same array until something changes. */
export const getFaces = (): readonly Face[] => faces;

/** This player first, then the friends who are online, each group by name. */
export function setFaces(next: readonly Face[]): void {
  faces = [...next].sort(
    (a, b) => Number(b.me) - Number(a.me) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name),
  );
}
