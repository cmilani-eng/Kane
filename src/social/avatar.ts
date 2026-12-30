/**
 * A player's character, on their profile and in lobbies. It is one of the Movie Animator's cartoon
 * people, stored as `<hair>-<colour>`; nothing is ever uploaded, so there is no picture to moderate.
 * OWNER_AVATAR belongs to the site's owner: database.rules.json refuses it to everybody else.
 *
 * Tested by: avatar.test.ts, rules-tests/players.rules.test.ts
 */
import { figureShapes, STICK_HEX } from '../games/movie-animator/movieFigure';
import { STICK_COLORS, type StickColor } from '../games/movie-animator/movieRules';
import { paintShapes, type Shape } from '../games/movie-animator/movieShapes';

export const OWNER_AVATAR = 'owner';
export const DEFAULT_AVATAR = 'blue-blue';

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
  const { hair, color } = avatarParts(avatar);
  return figureShapes(x, footY - size * 0.4, size, {
    ...(avatar === OWNER_AVATAR ? { variant: OWNER_AVATAR } : { variant: hair, tint: STICK_HEX[color] }),
    pose: walking ? 'walk' : 'idle',
    phase,
    facing,
  });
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
