/**
 * Horror Hub — what being caught looks like, story by story: how near his face is at each moment,
 * what his hands or his mouth do, and what it does to your view. Only numbers: horrorWorld.ts
 * draws them. `caught` is how long he has had you, in s, and `calm` leaves out all that shakes.
 *
 * Called by: ./horrorCast.ts, ./horrorWorld.ts
 */
import { MathUtils } from 'three';
import { CLOWN, FACE, SCREEN, STAB, type Goal } from './horrorRules';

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

/** The last creature gives no warning at all. There is nothing, and then there is its face, all of it, screaming and shaking, and nearer all the time. */
function byFace(caught: number, time: number, calm: boolean): Grip {
  if (caught >= FACE.gone) return { away: 0, light: 0, shut: 1 };
  if (calm) return { away: 0.42, light: 2.4 * smoothstep(caught, 0, 0.5), open: 0.4 };
  const hit = 0.6 + blow(caught, 4);
  return {
    away: lerp(0.5, 0.36, Math.min(1, caught / 0.1)) - 0.084 * (caught / FACE.gone),
    light: 2.4,
    // Its mouth snaps at you as it screams. Any wider, and the lips would hide its eyes.
    open: 0.2 + 0.35 * Math.sin(time * 38),
    aside: 0.012 * hit * Math.sin(time * 53),
    roll: 0.14 * hit * Math.sin(time * 31),
    hit,
    wide: 8 * Math.min(1, caught / 0.1),
  };
}

export const GRIPS: Record<Goal, (caught: number, time: number, calm: boolean) => Grip> = { escape: byStatic, chores: byClaws, party: byClown, rush: byFace };
