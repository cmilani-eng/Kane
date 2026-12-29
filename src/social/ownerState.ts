/** Whether the site's owner is signed in here. Kept free of Firebase so the picker can read it. */
let owner = false;

export const isOwner = (): boolean => owner;

export function setOwner(next: boolean): void {
  owner = next;
}
