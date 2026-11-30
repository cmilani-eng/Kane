/**
 * Pure layout numbers for the game picker, derived from the canvas width.
 * GamePickerScene calls this every time it builds, so the cards always follow the real
 * canvas size (it can be 0 at first and changes on resize and rotation).
 */

export interface PickerMetrics {
  /** Side gutter in px. */
  margin: number;
  /** Width of the card area in px. */
  contentW: number;
  /** Gap between cards in px. */
  gap: number;
  /** How many cards fit side by side. */
  columns: number;
  cardW: number;
  /** Size of the gradient "Games" title in px. */
  titleSize: number;
}

/** Wide enough for seven ~220px cards on a large 15–16" laptop. */
const MAX_CONTENT_W = 1720;
/** Comfortable width when a single row is not required. */
const MIN_CARD_W = 200;
/**
 * Narrowest multi-column card. Seven of these (+ gaps) fit in the content width of a
 * 1280px 15" laptop, so all hub games stay on one row without scrolling.
 */
export const ABS_MIN_CARD_W = 156;
const GAP = 16;
/** Cap so a future eighth game can still sit in one row on a wide laptop. */
const MAX_COLUMNS = 8;
const MAX_CARD_W = 360;

function clamp(min: number, value: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Returns null while the canvas has no size yet, so the scene waits for a resize.
 * `count` is how many games there are: with only a few, the cards stay a comfortable size
 * instead of spreading thin across the row. When every game fits side by side at
 * {@link ABS_MIN_CARD_W}, they share one row (15–16" laptops with seven games).
 */
export function pickerMetrics(width: number, count = MAX_COLUMNS): PickerMetrics | null {
  if (!Number.isFinite(width) || width < 1) return null;
  const margin = clamp(20, Math.round(width * 0.04), 36);
  const contentW = Math.max(1, Math.min(MAX_CONTENT_W, width - margin * 2));
  const n = Math.max(1, count);
  const oneRowMin = n * ABS_MIN_CARD_W + Math.max(0, n - 1) * GAP;
  // Prefer one row whenever the canvas is wide enough, even if cards dip below 200px.
  const minCard = oneRowMin <= contentW && n <= MAX_COLUMNS ? ABS_MIN_CARD_W : MIN_CARD_W;
  const fitting = clamp(1, Math.floor((contentW + GAP) / (minCard + GAP)), MAX_COLUMNS);
  const columns = Math.min(fitting, n);
  const raw = Math.floor((contentW - GAP * (columns - 1)) / columns);
  const cardW = Math.min(MAX_CARD_W, raw);
  return {
    margin,
    contentW,
    gap: GAP,
    columns,
    cardW,
    titleSize: Math.round(clamp(40, width * 0.09, 64)),
  };
}

/** Space kept clear after the Scoreboard button on the header row. */
const HEADER_GAP = 12;

/**
 * The header row has the Scoreboard button on the left and the language chips on the right.
 * `chipsW` is the width of the chips, `withWordW` that of the chips with the word "Language"
 * before them. On a phone the word goes first; only then is the button shrunk to fit.
 */
export function headerFit(
  contentW: number,
  buttonW: number,
  chipsW: number,
  withWordW: number,
): { showLanguageWord: boolean; buttonScale: number } {
  if (buttonW + HEADER_GAP + withWordW <= contentW) return { showLanguageWord: true, buttonScale: 1 };
  const room = Math.max(0, contentW - chipsW - HEADER_GAP);
  return { showLanguageWord: false, buttonScale: Math.min(1, room / Math.max(1, buttonW)) };
}

/** Resting tilt in degrees: odd cards lean left, even cards lean right, as on the old picker. */
export function cardTiltDeg(index: number): number {
  return index % 2 === 0 ? -1.6 : 1.4;
}

/** Furthest the page can scroll when the content is taller than the canvas. */
export function maxScroll(contentHeight: number, viewHeight: number): number {
  return Math.max(0, Math.ceil(contentHeight - viewHeight));
}

export function clampScroll(value: number, max: number): number {
  return clamp(0, value, max);
}

/** Next focused card for Tab / arrow keys. `current` is -1 before any card has focus. */
export function nextFocus(current: number, count: number, step: 1 | -1): number {
  if (count < 1) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

/** Card pictures are 5:3, like the old DOM cards' `aspect-[5/3]` image. */
export const COVER_ASPECT = 5 / 3;

/** Height of a card's picture for the width it is drawn at. */
export function coverHeight(width: number): number {
  return Math.round(width / COVER_ASPECT);
}

/** Padding and text sizes inside a card: narrower cards (several per row) use smaller ones. */
export function cardSizes(cardW: number): { pad: number; titleSize: number; blurbSize: number } {
  if (cardW < 180) return { pad: 12, titleSize: 18, blurbSize: 12 };
  if (cardW < 220) return { pad: 14, titleSize: 20, blurbSize: 13 };
  if (cardW < 320) return { pad: 18, titleSize: 24, blurbSize: 14 };
  return { pad: 24, titleSize: 30, blurbSize: 15 };
}
