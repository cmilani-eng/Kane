/**
 * Movie Animator — download JSON, share, and record a WebM of the short.
 * Pure browser helpers; the scene calls these after the movie is finished.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieExport.test.ts
 */
import { sceneColors } from './movieArt';
import { poseRig } from './moviePose';
import {
  defaultTitle,
  isSpeechId,
  sampleMovie,
  type ActorSample,
  type Movie,
  type ObjectKind,
  type PoseId,
} from './movieRules';
import { paintSpeechBubble, speechAnchor } from './movieSpeech';

export function movieFileName(movie: Movie, ext: string): string {
  const base = defaultTitle(movie)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'movie'}.${ext}`;
}

export function movieToJson(movie: Movie): string {
  return `${JSON.stringify(movie, null, 2)}\n`;
}

export function downloadTextFile(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadMovieJson(movie: Movie): void {
  downloadTextFile(movieFileName(movie, 'json'), movieToJson(movie));
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function shareMovie(
  movie: Movie,
): Promise<'shared' | 'copied' | 'downloaded' | 'cancelled'> {
  const title = defaultTitle(movie);
  const text = `${title} · ${movie.mode.toUpperCase()} · ${movie.scene} · ${movie.duration}s`;
  const file = new File([movieToJson(movie)], movieFileName(movie, 'json'), {
    type: 'application/json',
  });
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      const data: ShareData = { title, text, files: [file] };
      if (!navigator.canShare || navigator.canShare(data)) {
        await navigator.share(data);
        return 'shared';
      }
      await navigator.share({ title, text });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${text}\n\n${movieToJson(movie)}`);
      return 'copied';
    }
  } catch {
    // Fall through to a file download.
  }
  downloadMovieJson(movie);
  return 'downloaded';
}

// ---------------------------------------------------------------- offline frame paint (for WebM)

function paintStick(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color: string,
  pose: PoseId,
  phase: number,
): void {
  const s = scale;
  const rig = poseRig(pose, phase);
  const oy = cy + rig.lift * s;
  const hip = oy + s * 0.08;
  const shoulder = oy - s * 0.24;
  const headR = s * 0.13;
  const tip = (px: number, py: number): [number, number] => {
    if (!rig.lean) return [px, py];
    const dx = px - cx;
    const dy = py - hip;
    const c = Math.cos(rig.lean);
    const n = Math.sin(rig.lean);
    return [cx + dx * c - dy * n, hip + dx * n + dy * c];
  };
  const [neckX, neckY] = tip(cx, shoulder - headR * 0.6);
  const [shoulderX, shoulderY] = tip(cx, shoulder);
  const [headX, headY] = tip(cx, shoulder - headR * 1.55);
  const arms: [number, number][] = [
    tip(cx + rig.armL * s, oy + rig.armLY * s),
    tip(cx + rig.armR * s, oy + rig.armRY * s),
  ];
  const feet: [number, number][] = [
    [cx + rig.legL * s, oy + s * 0.4],
    [cx + rig.legR * s, oy + s * 0.4],
  ];
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.moveTo(neckX, neckY);
  ctx.lineTo(cx, hip);
  for (const [jx, jy] of arms) {
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(jx, jy);
  }
  for (const [jx, jy] of feet) {
    ctx.moveTo(cx, hip);
    ctx.lineTo(jx, jy);
  }
  ctx.stroke();
}

function paintBlocky(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color: string,
  pose: PoseId,
  phase: number,
): void {
  const s = scale * 0.55;
  const cycle = Math.sin(phase * Math.PI * 2);
  let lift = 0;
  if (pose === 'jump') lift = -s * (0.2 + Math.sin(phase * Math.PI) * 0.1);
  if (pose === 'sit') lift = s * 0.2;
  if (pose === 'dance' || pose === 'cheer') {
    lift = -s * (0.08 + Math.abs(cycle) * 0.08);
  }
  if (pose === 'sneak') lift = s * 0.12;
  if (pose === 'bow') lift = s * 0.08;
  const y = cy + lift;
  ctx.fillStyle = color;
  ctx.fillRect(cx - s * 0.35, y - s * 0.9, s * 0.7, s * 0.7);
  ctx.beginPath();
  ctx.arc(cx, y - s * 1.15, s * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a3344';
  ctx.fillRect(cx - s * 0.32, y - s * 0.2, s * 0.22, s * 0.55);
  ctx.fillRect(cx + s * 0.1, y - s * 0.2, s * 0.22, s * 0.55);
}

function paintObject(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  kind: ObjectKind,
): void {
  const s = scale * 0.5;
  if (kind === 'ball') {
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'crate') {
    ctx.fillStyle = '#d99a4e';
    ctx.fillRect(cx - s * 0.4, cy - s * 0.4, s * 0.8, s * 0.8);
  } else if (kind === 'tree') {
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(cx - s * 0.08, cy - s * 0.1, s * 0.16, s * 0.5);
    ctx.fillStyle = '#2fbf6e';
    ctx.beginPath();
    ctx.arc(cx, cy - s * 0.35, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'car') {
    ctx.fillStyle = '#4fb8ff';
    ctx.fillRect(cx - s * 0.6, cy - s * 0.15, s * 1.2, s * 0.35);
  } else if (kind === 'star') {
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const x = cx + Math.cos(a) * s * 0.45;
      const y = cy + Math.sin(a) * s * 0.45;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      const b = a + Math.PI / 5;
      ctx.lineTo(cx + Math.cos(b) * s * 0.18, cy + Math.sin(b) * s * 0.18);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(cx - s * 0.55, cy - s * 0.08, s * 1.1, s * 0.16);
  }
}

const STICK_HEX: Record<string, string> = {
  ink: '#1a2233',
  blue: '#2f6dff',
  red: '#e23d4a',
  green: '#2fbf6e',
};
const BODY_HEX: Record<string, string> = {
  strong: '#e07a3a',
  fat: '#f0ac1c',
  normal: '#6cc9ff',
  skinny: '#c59bff',
};

function paintSample(
  ctx: CanvasRenderingContext2D,
  sample: ActorSample,
  mode: Movie['mode'],
  w: number,
  h: number,
): void {
  const cx = sample.x * w;
  const cy = sample.y * h;
  const scale = Math.min(w, h) * 0.28;
  if (sample.kind === 'object') {
    paintObject(ctx, cx, cy, scale, sample.variant as ObjectKind);
    return;
  }
  if (mode === '2d') {
    paintStick(ctx, cx, cy, scale, STICK_HEX[sample.variant] ?? STICK_HEX.ink!, sample.pose, sample.phase);
  } else {
    paintBlocky(ctx, cx, cy, scale, BODY_HEX[sample.variant] ?? BODY_HEX.normal!, sample.pose, sample.phase);
  }
}

/** Draw one export frame onto a 2D canvas (works for both 2D and 3D movies). */
export function paintMovieFrame(
  ctx: CanvasRenderingContext2D,
  movie: Movie,
  t: number,
  w: number,
  h: number,
  speechText: (id: string) => string | null = defaultSpeechText,
): void {
  const colors = sceneColors(movie.scene);
  const sky = `#${colors.sky.toString(16).padStart(6, '0')}`;
  const ground = `#${colors.ground.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ground;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  const scale = Math.min(w, h) * 0.28;
  for (const sample of sampleMovie(movie, t)) {
    paintSample(ctx, sample, movie.mode, w, h);
    if (sample.kind !== 'character' || !sample.say) continue;
    const line = speechText(sample.say);
    if (!line) continue;
    const cx = sample.x * w;
    const cy = sample.y * h;
    paintSpeechBubble(ctx, cx, speechAnchor(cy, scale), line, Math.max(0.9, scale / 80));
  }
}

/** Fallback labels when the recorder runs without the live i18n table. */
function defaultSpeechText(id: string): string | null {
  if (!isSpeechId(id)) return null;
  const en: Record<string, string> = {
    hi: 'Hi!',
    bye: 'Bye!',
    wow: 'Wow!',
    help: 'Help!',
    yes: 'Yes!',
    no: 'No!',
    oops: 'Oops!',
    hey: 'Hey!',
    love: 'Love!',
    go: 'Go!',
  };
  return en[id] ?? null;
}

function pickRecorderMime(): string {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type;
  }
  return 'video/webm';
}

/**
 * Step through the movie on an offscreen canvas and return a WebM blob.
 * Returns null when MediaRecorder / captureStream is unavailable.
 */
export async function recordMovieWebm(
  movie: Movie,
  opts: {
    width?: number;
    height?: number;
    fps?: number;
    /** Turns a phrase id into the words in the player's language (English when left out). */
    speechText?: (id: string) => string | null;
  } = {},
): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  const width = opts.width ?? 640;
  const height = opts.height ?? 360;
  const fps = opts.fps ?? 12;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const stream = canvas.captureStream?.(fps);
  if (!stream) return null;

  const mime = pickRecorderMime();
  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_200_000 });
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      return null;
    }
  }

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => reject(new Error('recorder failed'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime }));
  });

  // Settled while frames are still painting; the result is read (and any failure caught) below.
  done.catch(() => undefined);

  try {
    recorder.start(100);
    const frames = Math.max(1, Math.ceil(movie.duration * fps));
    for (let i = 0; i <= frames; i++) {
      // The recorder can stop itself on an error; painting on would only waste the child's time.
      if (recorder.state === 'inactive') break;
      const t = (i / frames) * movie.duration;
      paintMovieFrame(ctx, movie, t, width, height, opts.speechText);
      // Let the capture stream pick up the frame.
      await new Promise((r) => setTimeout(r, Math.max(8, 1000 / fps)));
    }
    if (recorder.state !== 'inactive') recorder.stop();
    return await done;
  } catch {
    return null;
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}

export async function downloadMovieVideo(
  movie: Movie,
  speechText?: (id: string) => string | null,
): Promise<boolean> {
  const blob = await recordMovieWebm(movie, { speechText });
  if (!blob) return false;
  downloadBlob(movieFileName(movie, 'webm'), blob);
  return true;
}
