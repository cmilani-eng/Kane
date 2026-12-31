/** Whether the site's owner is signed in here. Kept free of Firebase so the picker can read it. */
let owner = false;
let freeFighters = false;

export const isOwner = (): boolean => owner;

export function setOwner(next: boolean): void {
  owner = next;
}

/** Whether every Fighter Heroes fighter is free here: for the owner, and for players the owner allowed in Admin. */
export const hasFreeFighters = (): boolean => owner || freeFighters;

export function setFreeFighters(next: boolean): void {
  freeFighters = next;
}
