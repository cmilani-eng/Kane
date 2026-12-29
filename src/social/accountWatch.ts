/**
 * Follows the signed-in account on every page of the site: shows the ban notice, tells a player
 * they are let back in, and notes when the account is the owner's.
 *
 * Called by: src/main.ts (this browser already has an account), src/firebase/auth.ts (a new sign-in)
 */
import { subscribeAuth } from '../firebase/auth';
import { hideBanNotice, showBanNotice, showUnbanNotice } from '../presentation/ui/banNotice';
import { setOwner } from './ownerState';
import { clearMyBan, socialReady, watchMyBan, watchOwner } from './social';

let started = false;

export function startAccountWatch(): void {
  if (started || !socialReady()) return;
  started = true;
  let uid: string | null = null;
  let stops: (() => void)[] = [];
  subscribeAuth((user) => {
    if ((user?.uid ?? null) === uid) return;
    uid = user?.uid ?? null;
    stops.forEach((stop) => stop());
    stops = [];
    setOwner(false);
    hideBanNotice();
    if (uid) stops = [watchOwner(uid, setOwner), followBan(uid)];
  });
}

function followBan(uid: string): () => void {
  let first = true;
  return watchMyBan(uid, (ban) => {
    if (ban?.on && !first) {
      window.location.assign('/'); // banned mid-game: a page load stops the game, its sound and any match
      return;
    }
    first = false;
    if (ban?.on) showBanNotice();
    else if (ban) showUnbanNotice(() => void clearMyBan(uid));
    else hideBanNotice();
  });
}
