/**
 * Horror Hub — what being caught looks like, story by story: how near his face is at each moment,
 * what his hands or his mouth do, and what it does to your view. Only numbers: horrorWorld.ts
 * draws them. `caught` is how long he has had you, in s, and `calm` leaves out all that shakes.
 *
 * Called by: ./horrorCast.ts, ./horrorWorld.ts
 */
import { MathUtils } from 'three';
import { BITE, CLOWN, EATEN, SCREEN, STAB, type Goal } from './horrorRules';

export interface Grip {
  /** How far his face is from yours, in m. 0 when he cannot be seen at all. */
  readonly away: number;
  /** 0..1: how black it has gone. */
  readonly shut?: number;
  /** How hard he shakes you, how much wider you see, in degrees, and how far you sink, in m. */
  readonly hit?: number;
  readonly wide?: number;
  readonly sag?: number;
  /** For a face that comes out of the dark: how much light there is on it, where on the screen it is, how crooked, and how far its mouth is open. */
  readonly light?: number;
  readonly aside?: number;
  readonly roll?: number;
  readonly open?: number;
  /** The man in the house: how far his claws are up, how far he has drawn them back, and how far in each hand is, all 0..1. */
  readonly strike?: { readonly up: number; readonly back: number; readonly hits: readonly [number, number] };
  /** The man made of static: below 0 his picture is off, and above 1 it is nearly all mouth. */
  readonly picture?: number;
}

const { smoothstep, lerp, clamp } = MathUtils;
/** From this far he comes out of the dark to where he has you. */
const COMES_FROM = 1.9;
const comes = (caught: number): number => Math.min(1, caught * 2.6) ** 2;
/** A blow: all there at once, and then dying away. */
const blow = (since: number, rate: number): number => (since < 0 ? 0 : Math.exp(-since * rate));

/** His hands take you by the head, and he looks. Somebody switches him off. When he comes back on he is all mouth. */
function byStatic(caught: number, _time: number, calm: boolean): Grip {
  const { off, back, gone } = SCREEN;
  if (caught < off) return { away: lerp(COMES_FROM, 0.82, comes(caught)) - 0.14 * smoothstep(caught, 0.4, off) };
  if (caught < back) return { away: 0.68, light: 0, picture: -clamp((caught - off) / (back - off), 0.01, 1) };
  const since = caught - back;
  const near = Math.min(1, since / (calm ? 0.6 : 0.07)) ** 2;
  return {
    away: lerp(0.68, calm ? 0.62 : 0.44 - since * 0.08, near),
    light: 0,
    picture: 1 + near * 0.25 + since * (calm ? 0.05 : 0.2),
    hit: calm ? 0 : 0.5 + blow(since, 4),
    wide: calm ? 0 : 18 * near,
    shut: caught < gone ? 0 : 1,
  };
}

/** He holds his claws up in front of you. He draws them back over his shoulders, as slowly as he likes, and keeps them there. Then one goes in, and then the other. */
function byClaws(caught: number, _time: number, calm: boolean): Grip {
  const { shows, drawn, first, last } = STAB;
  const back = smoothstep(caught, shows, drawn);
  const into = (at: number): number => clamp((caught - at) / 0.14 + 1, 0, 1) ** 2;
  const hits: [number, number] = [into(first), into(last - 0.04)];
  return {
    away: lerp(COMES_FROM, 0.68, comes(caught)) + 0.12 * back - 0.26 * hits[0] - 0.06 * smoothstep(caught, first + 0.1, last),
    strike: { up: smoothstep(caught, STAB.comes, shows - 0.15), back, hits },
    hit: calm ? 0 : 1.6 * blow(caught - first, 7),
    // It takes your legs away.
    sag: calm ? 0 : 0.3 * smoothstep(caught, first, last),
    shut: caught >= last ? 1 : 0.45 * blow(caught - first, 9),
  };
}

/**
 * The clown. First it is only dark. Then his face comes out of it, the wrong way up, and comes round
 * to yours without a sound; his mouth opens, and goes on opening, until you can see who is in there.
 * Then he screams, and whoever is in there comes out.
 */
function byClown(caught: number, time: number, calm: boolean): Grip {
  const { dark, looks, has } = CLOWN;
  if (caught < dark) return { away: 0, light: 0 };
  // Nothing is left but eyes, going back into the dark.
  if (caught >= has) return { away: 0.55 + (caught - has) * 1.6, open: 0.1, light: 0 };
  const u = (caught - dark) / (looks - dark);
  if (u < 1) {
    // His head comes round in three clicks.
    const clicks = [0.36, 0.46, 0.56].reduce((sum, at) => sum + smoothstep(u, at, at + 0.035), 0) / 3;
    return { away: lerp(0.72, 0.55, smoothstep(u, 0.1, 0.9)), aside: lerp(0.07, 0, clicks), roll: 2.3 * (1 - clicks) + 0.03 * Math.sin(time * 1.9), open: smoothstep(u, 0.6, 0.94), light: 1.3 * smoothstep(u, 0, 0.3) };
  }
  const since = caught - looks;
  const near = Math.min(1, since / (calm ? 0.6 : 0.06)) ** 2;
  const hit = calm ? 0 : 0.5 + blow(since, 4);
  return { away: lerp(0.55, calm ? 0.5 : 0.31 - since * 0.05, near), roll: Math.sin(time * 31) * 0.2 * hit, open: 1 + since * (calm ? 0.1 : 0.3), shut: smoothstep(caught, has - 0.12, has), light: lerp(1.3, 2, near), hit, wide: calm ? 0 : 24 * near };
}

/**
 * The last creature. In the dark its eyes open, all of them on you. It comes closer, with its teeth
 * working, and takes its time. Then it bites, lets go to look at you, throws you to the other side and
 * bites again, and the last time it swallows.
 */
function byTeeth(caught: number, time: number, calm: boolean): Grip {
  const { dark, eyes, bites, gone } = EATEN;
  if (caught < dark || caught >= gone) return { away: 0, light: 0, shut: caught < gone ? 0 : 1 };
  if (caught < bites) {
    const u = smoothstep(caught, eyes, bites);
    return { away: lerp(0.66, 0.4, u), light: 1.1 * smoothstep(caught, eyes, eyes + 0.45), open: 0.22 * u * (1 + 0.5 * Math.sin(time * 15)), roll: 0.35 * u + 0.05 * Math.sin(time * 1.7) };
  }
  const since = caught - bites;
  const down = smoothstep(caught, gone - 0.25, gone);
  if (calm) return { away: lerp(0.4, 0.85, Math.min(1, since / 0.6)), light: 1.3 * (1 - down), open: Math.min(1, since / 0.6), shut: down };
  const [bite, part] = [Math.floor(since / BITE), (since % BITE) / BITE];
  const last = since + BITE > gone - bites;
  const near = smoothstep(part, 0, 0.16) * (last ? 1 : 1 - smoothstep(part, 0.5, 0.8));
  const snap = last ? 0 : smoothstep(part, 0.2, 0.4) * (1 - smoothstep(part, 0.5, 0.7));
  const thrown = (bite % 2 ? 1 : -1) * Math.sin(smoothstep(part, 0.4, 1) * Math.PI) * Number(!last);
  return {
    away: lerp(bite ? 0.52 : 0.4, 0.2, near) - 0.06 * snap - 0.16 * down,
    aside: 0.12 * thrown,
    roll: 0.35 + 0.7 * thrown,
    open: 1 - 0.8 * snap,
    light: 1.6 * (1 - down),
    hit: 0.7 + near,
    wide: 26 * near,
    shut: Math.max(down, 0.8 * snap),
  };
}

export const GRIPS: Record<Goal, (caught: number, time: number, calm: boolean) => Grip> = { escape: byStatic, chores: byClaws, party: byClown, rush: byTeeth };
