/**
 * A player's character, on their profile and in lobbies: one of eight people and a shirt colour,
 * stored as `<person>-<colour>`. Nothing is ever uploaded, so there is no picture to moderate.
 * OWNER_AVATAR belongs to the site's owner: database.rules.json refuses it to everybody else.
 * docs/players.md says how the pictures in ./people are laid out and where they come from.
 *
 * Tested by: avatar.test.ts, rules-tests/players.rules.test.ts
 */
import { STICK_HEX } from '../games/movie-animator/movieFigure';
import { STICK_COLORS, type StickColor } from '../games/movie-animator/movieRules';
import { css } from '../games/movie-animator/movieShapes';

export const OWNER_AVATAR = 'owner';
export const DEFAULT_AVATAR = 'blue-blue';

/** One frame of a walk picture, and how far down it the feet stand. Frame 0 is standing still. */
const FRAME_W = 176;
const FRAME_H = 256;
const FEET = 245 / FRAME_H;
const STRIDE_FRAMES = 8;
const RETRY_MS = 5000;

export const PEOPLE = import.meta.glob<string>('./people/*.webp', { eager: true, query: '?url', import: 'default' });

/** The person and shirt colour in a stored avatar. Anything unreadable is the default character. */
export function avatarParts(avatar: string): { person: StickColor; color: StickColor } {
  const [person, color] = avatar.split('-');
  const known = (part: string | undefined): StickColor => STICK_COLORS.find((c) => c === part) ?? 'blue';
  return { person: known(person), color: known(color) };
}

const pictures = new Map<string, Promise<HTMLImageElement>>();
function picture(url: string): Promise<HTMLImageElement> {
  let loading = pictures.get(url);
  if (!loading) {
    const image = new Image();
    image.src = url;
    loading = image.decode().then(() => image);
    loading.catch(() => pictures.delete(url)); // so the next one to need it tries again
    pictures.set(url, loading);
  }
  return loading;
}

/** The picture with the shirt in its colour. The white shirt lies by itself, right of a face and under a walk. */
async function dressed(avatar: string, kind: 'face' | 'walk'): Promise<HTMLCanvasElement> {
  const owner = avatar === OWNER_AVATAR; // dressed already
  const { person: who, color } = avatarParts(avatar);
  const image = await picture(PEOPLE[`./people/${owner ? OWNER_AVATAR : who}-${kind}.webp`]!);
  const [dx, dy] = owner ? [0, 0] : kind === 'face' ? [image.width / 2, 0] : [0, image.height / 2];
  const layer = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement('canvas');
    canvas.width = image.width - dx;
    canvas.height = image.height - dy;
    return [canvas, canvas.getContext('2d')!];
  };
  const [person, ctx] = layer();
  ctx.drawImage(image, 0, 0);
  if (!owner) {
    const [shirt, dye] = layer();
    dye.drawImage(image, -dx, -dy);
    dye.globalCompositeOperation = 'multiply';
    dye.fillStyle = css(STICK_HEX[color]);
    dye.fillRect(0, 0, shirt.width, shirt.height);
    dye.globalCompositeOperation = 'destination-in';
    dye.drawImage(image, -dx, -dy);
    ctx.globalCompositeOperation = 'lighter'; // the person has a hole exactly where the shirt goes
    ctx.drawImage(shirt, 0, 0);
  }
  return person;
}

export interface AvatarPose {
  walking?: boolean;
  /** Where the character is in a stride, 0 to 1. */
  phase?: number;
  facing?: 1 | -1;
}

const walks = new Map<string, HTMLCanvasElement | null>();

/** Draws the character with its feet at (x, footY), in a frame `size` tall. Only its shadow shows until the picture is here. */
export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  avatar: string,
  x: number,
  footY: number,
  size: number,
  { walking = false, phase = 0, facing = 1 }: AvatarPose = {},
): void {
  if (!walks.has(avatar)) {
    walks.set(avatar, null);
    dressed(avatar, 'walk').then(
      (sheet) => walks.set(avatar, sheet),
      () => setTimeout(() => walks.delete(avatar), RETRY_MS),
    );
  }
  ctx.fillStyle = 'rgba(5, 16, 29, 0.3)';
  ctx.beginPath();
  ctx.ellipse(x, footY, size * 0.19, size * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  const sheet = walks.get(avatar);
  if (!sheet) return;
  const frame = walking ? 1 + (Math.floor(phase * STRIDE_FRAMES) % STRIDE_FRAMES) : 0;
  const width = (size * FRAME_W) / FRAME_H;
  ctx.save();
  ctx.translate(x, footY - size * FEET);
  ctx.scale(facing, 1);
  ctx.drawImage(sheet, frame * FRAME_W, 0, FRAME_W, FRAME_H, -width / 2, 0, width, size);
  ctx.restore();
}

/** A round portrait, `px` CSS pixels across. */
export function avatarCanvas(avatar: string, px: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(px * dpr);
  canvas.style.width = canvas.style.height = `${px}px`;
  canvas.className = 'shrink-0 rounded-full bg-linear-to-b from-[#e9f1f8] to-[#8ea6bf]';
  canvas.setAttribute('aria-hidden', 'true');
  dressed(avatar, 'face').then(
    (face) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(face, 0, 0, canvas.width, canvas.height);
    },
    (error: unknown) => console.warn('[KANE] avatar picture did not load', error),
  );
  return canvas;
}
