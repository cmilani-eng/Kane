/**
 * Follows the signed-in account on every page of the site: shows the ban notice, tells a player
 * they are let back in, notes when the account is the owner's or has free fighters, and keeps the pictures of the player
 * and their friends for the top of the picker, with who is online. Shows the friends' invites too.
 *
 * Called by: src/main.ts (this browser already has an account), src/firebase/auth.ts (a new sign-in)
 */
import { subscribeAuth } from '../firebase/auth';
import { hideBanNotice, showBanNotice, showUnbanNotice } from '../presentation/ui/banNotice';
import { drawInviteKey } from '../presentation/ui/inviteKey';
import { inviteToShow, showInviteNotice } from '../presentation/ui/inviteNotice';
import { avatarCanvas } from './avatar';
import { getFaces, setFaces, type Face } from './faces';
import { setFreeFighters, setOwner } from './ownerState';
import {
  clearMyBan,
  goOnline,
  removeInvite,
  socialReady,
  watchFreeFighters,
  watchFriends,
  watchInvites,
  watchMyBan,
  watchOnline,
  watchOwner,
  watchPlayer,
  type Invite,
} from './social';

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
    setFreeFighters(false);
    hideBanNotice();
    if (uid) stops = [watchOwner(uid, setOwner), watchFreeFighters(uid, setFreeFighters), followBan(uid), followFaces(uid)];
  });
}

function followFaces(me: string): () => void {
  const people = new Map<string, { face: Face | null; online: boolean; stop: () => void }>();
  let goOffline: (() => void) | null = null;
  let invites: Record<string, Invite> = {};
  const show = (): void => {
    setFaces([...people.values()].flatMap(({ face, online }) => (face ? [{ ...face, online }] : [])));
    showInviteNotice(inviteToShow(invites, getFaces()), (from) => removeInvite(me, from));
    drawInviteKey();
  };

  const follow = (uid: string): void => {
    const person = { face: null as Face | null, online: false, stop: () => undefined as void };
    people.set(uid, person);
    const stops = [
      watchPlayer(uid, (player) => {
        person.face = player && {
          uid,
          me: uid === me,
          name: player.name,
          online: false,
          avatar: player.avatar,
          picture: avatarCanvas(player.avatar, 44),
        };
        if (uid === me && player) goOffline ??= goOnline(me); // friends need a profile, so nobody could see it before
        show();
      }),
      watchOnline(uid, (online) => {
        person.online = online;
        show();
      }),
    ];
    person.stop = () => stops.forEach((stop) => stop());
  };

  follow(me);
  const stopFriends = watchFriends(me, (friends) => {
    for (const [uid, person] of people) {
      if (uid === me || friends[uid] === 'yes') continue;
      person.stop();
      people.delete(uid);
    }
    for (const [uid, state] of Object.entries(friends)) if (state === 'yes' && !people.has(uid)) follow(uid);
    show();
  });
  const stopInvites = watchInvites(me, (next) => {
    invites = next;
    show();
  });
  return () => {
    stopInvites();
    showInviteNotice(null);
    stopFriends();
    people.forEach((person) => person.stop());
    goOffline?.();
    setFaces([]);
    drawInviteKey();
  };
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
