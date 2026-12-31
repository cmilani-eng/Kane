/**
 * Movie Animator — download JSON, share, and record a WebM of the short with its sound.
 * Pure browser helpers; the scene calls these after the movie is finished. A frame is painted
 * from the same shape lists as the stage, so the video looks like what the player made.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieExport.test.ts
 */
import { actorScale, nightScene, sceneColors } from './movieArt';
import { effectShapes, stageShake } from './movieEffects';
import { figureShapes, figureTall, objectShapes } from './movieFigure';
import { poseRig } from './moviePose';
import {
  activeCues,
  defaultTitle,
  isSpeechId,
  sampleMovie,
  sceneAt,
  spokenLine,
  type ActorSample,
  type Movie,
  type ObjectKind,
  type SceneId,
} from './movieRules';
import { css, paintShapes } from './movieShapes';
import { paintSpeechBubble, speechAnchor } from './movieSpeech';
import { movieLink } from './movieLink';
import { paintBackdrop } from './movieStageArt';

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

/** Shares a link that opens the movie; the movie file goes along where the device can send files. */
export async function shareMovie(
  movie: Movie,
): Promise<'shared' | 'copied' | 'downloaded' | 'cancelled'> {
  const title = defaultTitle(movie);
  let url: string | undefined;
  try {
    if (typeof location !== 'undefined') url = await movieLink(movie, location.href);
  } catch {
    // No link on this browser: the file and the text still go.
  }
  const text = `${title} · ${movie.mode.toUpperCase()} · ${movie.scene} · ${movie.duration}s`;
  const file = new File([movieToJson(movie)], movieFileName(movie, 'json'), {
    type: 'application/json',
  });
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      const data: ShareData = { title, text, files: [file] };
      if (!url && (!navigator.canShare || navigator.canShare(data))) {
        await navigator.share(data);
        return 'shared';
      }
      await navigator.share(url ? { title, text, url } : { title, text });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url ?? `${text}\n\n${movieToJson(movie)}`);
      return 'copied';
    }
  } catch {
    // Fall through to a file download.
  }
  downloadMovieJson(movie);
  return 'downloaded';
}

// ---------------------------------------------------------------- offline frame paint (for WebM)

/** A stand-in for a 3D character, used only when the real 3D stage cannot be drawn for the video. */
function paintBlocky(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color: string,
  sample: ActorSample,
): void {
  const s = scale * 0.55;
  const rig = poseRig(sample.pose, sample.phase);
  const stretch = sample.stretch ?? 1;
  ctx.save();
  ctx.translate(cx, cy + rig.lift * scale);
  ctx.rotate((rig.spin + rig.lean * 0.5) * (sample.facing ?? 1));
  ctx.scale(1 / Math.sqrt(stretch), stretch);
  ctx.fillStyle = color;
  ctx.fillRect(-s * 0.35, -s * 0.9, s * 0.7, s * 0.7);
  ctx.beginPath();
  ctx.arc(0, -s * 1.15, s * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a3344';
  ctx.fillRect(-s * 0.32, -s * 0.2, s * 0.22, s * 0.55);
  ctx.fillRect(s * 0.1, -s * 0.2, s * 0.22, s * 0.55);
  ctx.restore();
}

const BODY_HEX: Record<string, string> = {
  strong: '#e07a3a',
  fat: '#f0ac1c',
  normal: '#6cc9ff',
  skinny: '#c59bff',
};

export interface FrameOptions {
  /** Turns a phrase id into the words in the player's language (English when left out). */
  readonly speechText?: (id: string) => string | null;
  /** The scene already painted at this size, so it is not repainted for every frame. */
  readonly backdrop?: (scene: SceneId) => CanvasImageSource | null;
  /** Draws a 3D movie's cast and set for this moment and hands back the picture, or null. */
  readonly stage3d?: (samples: readonly ActorSample[], scene: SceneId) => CanvasImageSource | null;
  /** Where a 3D actor's head was drawn (a 0..1 point of the frame), for its speech bubble. */
  readonly headAt?: (actorId: string) => { x: number; y: number } | null;
}

/** Draw one export frame onto a 2D canvas: the set, the cast, speech and effects. */
export function paintMovieFrame(
  ctx: CanvasRenderingContext2D,
  movie: Movie,
  t: number,
  w: number,
  h: number,
  options: FrameOptions | ((id: string) => string | null) = {},
): void {
  const opts: FrameOptions = typeof options === 'function' ? { speechText: options } : options;
  const speechText = opts.speechText ?? defaultSpeechText;
  const frame = { x: 0, y: 0, w, h };
  const scale = actorScale(frame);
  const samples = sampleMovie(movie, t);
  const active = activeCues(movie, t);
  const shake = stageShake(active, scale);
  const scene = sceneAt(movie, t);

  ctx.save();
  ctx.fillStyle = css(sceneColors(scene).sky);
  ctx.fillRect(0, 0, w, h);
  ctx.translate(shake.dx, shake.dy);

  const world = movie.mode === '3d' ? (opts.stage3d?.(samples, scene) ?? null) : null;
  if (world) {
    ctx.drawImage(world, 0, 0, w, h);
  } else {
    const sheet = opts.backdrop?.(scene);
    if (sheet) ctx.drawImage(sheet, 0, 0, w, h);
    else paintBackdrop(ctx, w, h, scene);
    // Back to front, so an actor standing nearer the camera overlaps one behind.
    for (const sample of [...samples].sort((a, b) => a.y - b.y)) {
      const cx = sample.x * w;
      const cy = sample.y * h;
      if (sample.kind === 'object') {
        paintShapes(ctx, objectShapes(sample.variant as ObjectKind, cx, cy, scale, sample.stretch, false, sample.phase));
      } else if (movie.mode === '2d') {
        paintShapes(
          ctx,
          figureShapes(cx, cy, scale, {
            variant: sample.variant,
            pose: sample.pose,
            phase: sample.phase,
            facing: sample.facing,
            turned: sample.turned,
            stretch: sample.stretch,
            outline: nightScene(scene) ? 0xcfe6ff : 0x05101d,
          }),
        );
      } else {
        paintBlocky(ctx, cx, cy, scale * 1.4, BODY_HEX[sample.variant] ?? BODY_HEX.normal!, sample);
      }
    }
  }

  for (const sample of samples) {
    const line = spokenLine(sample, speechText);
    if (!line) continue;
    const head = world ? (opts.headAt?.(sample.id) ?? null) : null;
    const lift = (movie.mode === '3d' ? 1.15 : 1) * figureTall(sample.variant);
    const bx = (head?.x ?? sample.x) * w;
    const by = head ? head.y * h : speechAnchor(sample.y * h, scale * lift);
    paintSpeechBubble(ctx, bx, by, line, Math.max(0.85, scale / 70), frame);
  }
  for (const { cue, age } of active) {
    paintShapes(ctx, effectShapes(cue.fx, age, cue.x * w, cue.y * h, scale, frame), frame);
  }
  ctx.restore();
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

/**
 * The format to record in. H.264 with AAC comes first: it is what QuickTime, phones and YouTube
 * all take, and is saved as a .mov. A browser that cannot record it falls back to WebM.
 */
export function pickRecorderMime(
  supported: (type: string) => boolean = (type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type),
): string {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4;codecs=avc1',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  return candidates.find(supported) ?? 'video/webm';
}

/**
 * The file ending for a recording. An MP4 recording is given .mov: the two formats share their
 * layout, and QuickTime, video editors and YouTube all open an H.264 one under either name.
 */
export function videoFileKind(mime: string): 'mov' | 'webm' {
  return /^video\/(mp4|quicktime)/i.test(mime) ? 'mov' : 'webm';
}

export interface RecordOptions extends FrameOptions {
  width?: number;
  height?: number;
  fps?: number;
  /** The studio's sound, recorded alongside the picture. */
  audioTrack?: MediaStreamTrack | null;
  /** Called as the recording moves from one movie time to the next, to play the sound for that stretch. */
  onAdvance?: (from: number, to: number) => void;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Play the movie through on an offscreen canvas, in real time, and return the recording
 * (H.264 where the browser can make it, else WebM).
 * Returns null when MediaRecorder / captureStream is unavailable.
 */
export async function recordMovieWebm(movie: Movie, opts: RecordOptions = {}): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  const width = opts.width ?? 640;
  const height = opts.height ?? 360;
  const fps = opts.fps ?? 20;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const stream = canvas.captureStream?.(fps);
  if (!stream) return null;
  if (opts.audioTrack) {
    try {
      stream.addTrack(opts.audioTrack);
    } catch {
      // A silent video beats no video.
    }
  }

  // Each set is painted once, the first time the movie cuts to it, and stamped under its frames.
  const sheets = new Map<SceneId, HTMLCanvasElement>();
  const backdrop = (scene: SceneId): CanvasImageSource | null => {
    let sheet = sheets.get(scene);
    if (!sheet) {
      sheet = document.createElement('canvas');
      sheet.width = width;
      sheet.height = height;
      const sheetCtx = sheet.getContext('2d');
      if (!sheetCtx) return null;
      paintBackdrop(sheetCtx, width, height, scene);
      sheets.set(scene, sheet);
    }
    return sheet;
  };
  const frameOptions: FrameOptions = { speechText: opts.speechText, backdrop, stage3d: opts.stage3d, headAt: opts.headAt };

  const mime = pickRecorderMime();
  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_000_000 });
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
    // The recorder stamps frames by the clock, so the movie is played by the clock too: the
    // picture and the sound then stay in step however long a frame takes to paint.
    const began = now();
    let last = 0;
    for (;;) {
      // The recorder can stop itself on an error; painting on would only waste the child's time.
      if (recorder.state === 'inactive') break;
      const t = Math.min(movie.duration, (now() - began) / 1000);
      paintMovieFrame(ctx, movie, t, width, height, frameOptions);
      if (t > last) opts.onAdvance?.(last, t);
      last = t;
      if (t >= movie.duration) break;
      await new Promise((r) => setTimeout(r, Math.max(8, 1000 / fps)));
    }
    // Hold the last frame a moment so the final sounds are not cut off.
    await new Promise((r) => setTimeout(r, 250));
    if (recorder.state !== 'inactive') recorder.stop();
    return await done;
  } catch {
    return null;
  } finally {
    // The sound track belongs to the studio; only the picture's own tracks are stopped.
    for (const track of stream.getTracks()) if (track !== opts.audioTrack) track.stop();
  }
}

/** Records the movie and saves it. Says which kind of file was saved, or null when none could be. */
export async function downloadMovieVideo(movie: Movie, opts: RecordOptions = {}): Promise<'mov' | 'webm' | null> {
  const blob = await recordMovieWebm(movie, opts);
  if (!blob) return null;
  const kind = videoFileKind(blob.type);
  downloadBlob(movieFileName(movie, kind), blob);
  return kind;
}
