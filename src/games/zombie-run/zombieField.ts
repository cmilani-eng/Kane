/**
 * Zombie Run — the field as the player sees it: a strip of ground running away from the fence,
 * drawn smaller the further off it is. A zombie stands at (x, d): x from -1 (left) to 1 (right),
 * d from 1 (the far end, where zombies arrive) to 0 (at the fence). `project` turns that into a
 * spot on the 960 x 540 picture, and the shapes below say where on that picture a shot counts.
 * The rules and the artwork both use these, so what looks like a hit is one.
 *
 * Called by: ./zombieRules.ts, ./zombieArt.ts, ./zombieIndexArt.ts, ./ZombieRunScene.ts
 * Tested by: ./zombieField.test.ts
 */
import { buildOf, type ZombieType } from './zombieKinds';

export const VIEW_W = 960;
export const VIEW_H = 540;
/** Where the far end of the field meets the sky. */
export const HORIZON_Y = 168;
/** Where a zombie's feet are when it has reached the fence. */
export const FENCE_Y = 462;
const FAR_SCALE = 0.34;
const NEAR_SCALE = 1.12;
const FAR_HALF_WIDTH = 250;
const NEAR_HALF_WIDTH = 420;
/** Above 1 the far half of the field is squeezed, as distance does. */
const DEPTH_CURVE = 1.35;

export interface Spot {
  readonly x: number;
  readonly y: number;
  /** Size of things standing here, against their size at arm's length. */
  readonly scale: number;
}

export function project(x: number, d: number): Spot {
  const near = Math.pow(1 - Math.min(1, Math.max(0, d)), DEPTH_CURVE);
  return {
    x: VIEW_W / 2 + x * (FAR_HALF_WIDTH + (NEAR_HALF_WIDTH - FAR_HALF_WIDTH) * near),
    y: HORIZON_Y + (FENCE_Y - HORIZON_Y) * near,
    scale: FAR_SCALE + (NEAR_SCALE - FAR_SCALE) * near,
  };
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const inRect = (rect: Rect, px: number, py: number): boolean =>
  px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;

/** Keys drawn on the picture itself. The scene checks a tap against them before it fires. */
export const PAUSE_BUTTON: Rect = { x: VIEW_W - 58, y: 10, w: 48, h: 44 };
export const RELOAD_BUTTON: Rect = { x: VIEW_W - 136, y: VIEW_H - 60, w: 124, h: 50 };
/** Shows the weapon in hand; a press takes up the next one. */
export const WEAPON_BUTTON: Rect = { x: RELOAD_BUTTON.x - 134, y: RELOAD_BUTTON.y, w: 124, h: 50 };

// ---------------------------------------------------------------- where a shot counts

/** A zombie on the picture: a round head and a box for the rest of it. */
export interface Figure {
  readonly headX: number;
  readonly headY: number;
  readonly headR: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A head is never a smaller mark than this, so a far-off zombie can still be headshot. */
const MIN_HEAD_R = 8;

/** `lift` is how far off the ground it is, in the figure's own units: a Hopper in mid-leap. */
export function figureOf(type: ZombieType, x: number, d: number, lift = 0): Figure {
  const spot = project(x, d);
  const build = buildOf(type);
  const s = spot.scale * build.size;
  const ground = spot.y - lift * s;
  const low = build.trick === 'crawl';
  return {
    headX: spot.x,
    headY: ground - (low ? 24 : 98) * s,
    headR: Math.max(MIN_HEAD_R, (low ? 17 : 21) * s),
    left: spot.x - (low ? 36 : 25) * s,
    right: spot.x + (low ? 36 : 25) * s,
    top: ground - (low ? 30 : 80) * s,
    bottom: ground,
  };
}

export type Zone = 'head' | 'body';

/** What a shot at (px, py) strikes on this figure. `slop` widens every mark: a fingertip is not a crosshair. */
export function zoneAt(figure: Figure, px: number, py: number, slop = 0): Zone | null {
  if (Math.hypot(px - figure.headX, py - figure.headY) <= figure.headR + slop) return 'head';
  const inBox =
    px >= figure.left - slop && px <= figure.right + slop && py >= figure.top - slop && py <= figure.bottom + slop * 0.5;
  return inBox ? 'body' : null;
}

/** A practice board on its post: a round face with a bullseye in the middle. */
export interface Board {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export function boardOf(x: number, d: number): Board {
  const spot = project(x, d);
  return { x: spot.x, y: spot.y - 74 * spot.scale, r: Math.max(11, 36 * spot.scale) };
}

/** The gold middle of a board, as a share of its radius. */
export const BULLSEYE = 0.38;

export function boardZoneAt(board: Board, px: number, py: number, slop = 0): 'bullseye' | 'ring' | null {
  const reach = Math.hypot(px - board.x, py - board.y);
  if (reach <= board.r * BULLSEYE + slop * 0.5) return 'bullseye';
  return reach <= board.r + slop ? 'ring' : null;
}
