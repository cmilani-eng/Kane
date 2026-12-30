/**
 * A player's character, on their profile and in lobbies. It is one of the Movie Animator's cartoon
 * people, stored as `<hair>-<colour>`; nothing is ever uploaded, so there is no picture to moderate.
 * OWNER_AVATAR belongs to the site's owner: database.rules.json refuses it to everybody else.
 *
 * Tested by: avatar.test.ts, rules-tests/players.rules.test.ts
 */
import { figureShapes, starPoints, STICK_HEX } from '../games/movie-animator/movieFigure';
import { STICK_COLORS, type StickColor } from '../games/movie-animator/movieRules';
import { paintShapes, shade, type Shape } from '../games/movie-animator/movieShapes';

export const OWNER_AVATAR = 'owner';
export const DEFAULT_AVATAR = 'blue-blue';
const GOLD = 0xffc02e;
const CAPE = 0x7b2fd0;

/** The hair and colour in a stored avatar. Anything unreadable is the default character. */
export function avatarParts(avatar: string): { hair: StickColor; color: StickColor } {
  const [hair, color] = avatar.split('-');
  const known = (part: string | undefined): StickColor => STICK_COLORS.find((c) => c === part) ?? 'blue';
  return { hair: known(hair), color: known(color) };
}

export interface AvatarPose {
  walking?: boolean;
  /** Where the character is in a stride, 0 to 1. */
  phase?: number;
  facing?: 1 | -1;
}

/** The character `size` tall with its feet at (x, footY). */
export function avatarShapes(
  avatar: string,
  x: number,
  footY: number,
  size: number,
  { walking = false, phase = 0, facing = 1 }: AvatarPose = {},
): Shape[] {
  const owner = avatar === OWNER_AVATAR;
  const { hair, color } = avatarParts(avatar);
  const cy = footY - size * 0.4;
  const figure = figureShapes(x, cy, size, {
    variant: owner ? 'crown' : hair,
    tint: owner ? GOLD : STICK_HEX[color],
    pose: walking ? 'walk' : 'idle',
    phase,
    facing,
  });
  if (!owner) return figure;

  const at = (dx: number, dy: number): [number, number] => [x + dx * size * facing, cy + dy * size];
  const sway = walking ? Math.sin(phase * Math.PI * 2) * 0.03 : 0;
  const cape = (grow: number, c: number): Shape => ({
    k: 'poly',
    p: [...at(0.06 + grow, -0.25 - grow), ...at(-0.1 - grow, -0.25 - grow), ...at(-0.36 - grow + sway, 0.3 + grow), ...at(0.1 + grow, 0.3 + grow)],
    c,
  });
  const stars = [[-0.42, -0.42, 0.05], [0.4, -0.5, 0.06], [0.44, 0.02, 0.04]].map(([dx, dy, r]): Shape => {
    const [sx, sy] = at(dx!, dy!);
    return { k: 'poly', p: starPoints(sx, sy, r! * size, r! * size * 0.45), c: 0xfff1a8 };
  });
  return [...stars, cape(0.02, shade(CAPE, -0.55)), cape(0, CAPE), ...figure];
}

/** A square portrait, `px` CSS pixels across. */
export function avatarCanvas(avatar: string, px: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(px * dpr);
  canvas.style.width = canvas.style.height = `${px}px`;
  canvas.className = 'shrink-0';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(dpr, dpr);
    paintShapes(ctx, avatarShapes(avatar, px / 2, px * 0.92, px * 0.72));
  }
  return canvas;
}
