/**
 * Pure layout numbers for the game picker, derived from the canvas size.
 * GamePickerScene calls this every time it builds, so the cards always follow the real
 * canvas size (it can be 0 at first and changes on resize and rotation).
 *
 * Target: up to twelve games on a 15–16" laptop, six per row, two rows, without scrolling.
 */

export type PickerDensity = 'roomy' | 'snug' | 'tight';

export interface PickerChrome {
  /** Top padding above the header row. */
  top: number;
  /** Space after the header before the title. */
  afterHeader: number;
  /** Space after the title before the subtitle. */
  afterTitle: number;
  /** Space after the subtitle before the first card row. */
  afterSubtitle: number;
  /** Subtitle font size in px. */
  subtitleSize: number;
  /** Extra space above the footer baseline. */
  beforeFooter: number;
  /** Space from footer baseline to the bottom of the page. */
  afterFooter: number;
}

export interface PickerMetrics {
  /** Side gutter in px. */
  margin: number;
  /** Width of the card area in px. */
  contentW: number;
  /** Gap between cards in px. */
  gap: number;
  /** How many cards fit side by side (1 to 6). */
  columns: number;
  cardW: number;
  /** Size of the gradient "Games" title in px. */
  titleSize: number;
  /** Vertical density so two rows of six can fit a short laptop viewport. */
  density: PickerDensity;
  chrome: PickerChrome;
}

const MAX_CONTENT_W = 1500;
/** Narrow enough that six columns still fit a 1280px 15" laptop. */
const MIN_CARD_W = 188;
const GAP_ROOMY = 16;
const GAP_SNUG = 12;
const GAP_TIGHT = 10;
/** Six per row: twelve games = two rows on a 15–16" laptop. */
const MAX_COLUMNS = 6;
const MAX_CARD_W = 360;
/** Design rows to keep on screen when the canvas is wide enough for six columns. */
const SCREEN_ROWS = 2;

const CHROME: Record<PickerDensity, PickerChrome> = {
  roomy: {
    top: 28,
    afterHeader: 20,
    afterTitle: 8,
    afterSubtitle: 28,
    subtitleSize: 16,
    beforeFooter: 4,
    afterFooter: 28,
  },
  snug: {
    top: 18,
    afterHeader: 12,
    afterTitle: 4,
    afterSubtitle: 14,
    subtitleSize: 14,
    beforeFooter: 2,
    afterFooter: 18,
  },
  tight: {
    top: 12,
    afterHeader: 8,
    afterTitle: 2,
    afterSubtitle: 10,
    subtitleSize: 13,
    beforeFooter: 0,
    afterFooter: 14,
  },
};

function clamp(min: number, value: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function gapFor(density: PickerDensity): number {
  if (density === 'tight') return GAP_TIGHT;
  if (density === 'snug') return GAP_SNUG;
  return GAP_ROOMY;
}

function titleSizeFor(width: number, density: PickerDensity): number {
  const base = Math.round(clamp(40, width * 0.09, 64));
  if (density === 'tight') return Math.min(base, 48);
  if (density === 'snug') return Math.min(base, 56);
  return base;
}

/**
 * Padding and text sizes inside a card. Narrower cards and tighter density use smaller ones.
 */
export function cardSizes(
  cardW: number,
  density: PickerDensity = 'roomy',
): { pad: number; titleSize: number; blurbSize: number; playH: number; coverScale: number } {
  if (density === 'tight') {
    return { pad: 10, titleSize: 16, blurbSize: 11, playH: 34, coverScale: 0.52 };
  }
  if (density === 'snug') {
    return { pad: 12, titleSize: 18, blurbSize: 12, playH: 40, coverScale: 0.68 };
  }
  if (cardW < 320) return { pad: 18, titleSize: 24, blurbSize: 14, playH: 48, coverScale: 1 };
  return { pad: 24, titleSize: 30, blurbSize: 15, playH: 48, coverScale: 1 };
}

/** Card pictures are 5:3, like the old DOM cards' `aspect-[5/3]` image. */
export const COVER_ASPECT = 5 / 3;

/** Height of a card's picture for the width it is drawn at. */
export function coverHeight(width: number, density: PickerDensity = 'roomy'): number {
  const scale = cardSizes(width, density).coverScale;
  return Math.round((width / COVER_ASPECT) * scale);
}

/**
 * Conservative card height used to pick density before Phaser measures real text.
 * Assumes a wrapped title and a short blurb so locales other than English still fit.
 */
export function estimateCardHeight(cardW: number, density: PickerDensity): number {
  const size = cardSizes(cardW, density);
  const innerW = Math.max(1, cardW - size.pad * 2);
  const coverH = coverHeight(innerW, density);
  const pillH = density === 'tight' ? 22 : density === 'snug' ? 24 : 28;
  const titleLines = cardW < 240 || density !== 'roomy' ? 2 : 1;
  const blurbLines = density === 'roomy' ? 3 : 2;
  const afterCover = density === 'tight' ? 6 : density === 'snug' ? 8 : 14;
  const afterPills = density === 'tight' ? 6 : density === 'snug' ? 8 : 12;
  const afterTitle = density === 'tight' ? 4 : density === 'snug' ? 5 : 8;
  const afterBlurb = density === 'tight' ? 8 : density === 'snug' ? 10 : 18;
  return (
    size.pad +
    coverH +
    afterCover +
    pillH +
    afterPills +
    Math.ceil(size.titleSize * 1.25) * titleLines +
    afterTitle +
    Math.ceil(size.blurbSize * 1.4) * blurbLines +
    afterBlurb +
    size.playH +
    size.pad
  );
}

/** Header + title + subtitle + footer around the card grid. */
export function estimateChromeHeight(titleSize: number, chrome: PickerChrome): number {
  // Header row is ~48px tall from the top padding origin used in GamePickerScene.
  const headerBlock = 48 + chrome.afterHeader;
  const subtitleBlock = Math.ceil(chrome.subtitleSize * 1.3) + chrome.afterSubtitle;
  const footerBlock = chrome.beforeFooter + 24 + chrome.afterFooter;
  return chrome.top + headerBlock + titleSize + chrome.afterTitle + subtitleBlock + footerBlock;
}

export function estimatePageHeight(
  cardW: number,
  columns: number,
  count: number,
  density: PickerDensity,
  titleSize: number,
  chrome: PickerChrome,
  rowsToFit = Math.ceil(Math.max(1, count) / Math.max(1, columns)),
): number {
  const rows = Math.max(1, rowsToFit);
  const gap = gapFor(density);
  const cardH = estimateCardHeight(cardW, density);
  return estimateChromeHeight(titleSize, chrome) + rows * cardH + Math.max(0, rows - 1) * gap;
}

/**
 * Returns null while the canvas has no size yet, so the scene waits for a resize.
 * `count` is how many games there are: with only a few, the cards stay a comfortable size
 * instead of spreading thin across the row. When `height` is set, density tightens so that
 * two rows of six still fit a short 15" laptop viewport.
 */
export function pickerMetrics(
  width: number,
  count = MAX_COLUMNS,
  height?: number,
): PickerMetrics | null {
  if (!Number.isFinite(width) || width < 1) return null;
  const margin = clamp(20, Math.round(width * 0.04), 36);
  const contentW = Math.max(1, Math.min(MAX_CONTENT_W, width - margin * 2));
  const n = Math.max(1, count);
  const fitting = clamp(1, Math.floor((contentW + GAP_ROOMY) / (MIN_CARD_W + GAP_ROOMY)), MAX_COLUMNS);
  const columns = Math.min(fitting, n);
  const densities: PickerDensity[] =
    Number.isFinite(height) && (height as number) >= 1 ? ['roomy', 'snug', 'tight'] : ['roomy'];

  let chosen: PickerMetrics | null = null;
  for (const density of densities) {
    const gap = gapFor(density);
    const raw = Math.floor((contentW - gap * (columns - 1)) / columns);
    const cardW = Math.min(MAX_CARD_W, raw);
    const titleSize = titleSizeFor(width, density);
    const chrome = CHROME[density];
    const metrics: PickerMetrics = {
      margin,
      contentW,
      gap,
      columns,
      cardW,
      titleSize,
      density,
      chrome,
    };
    chosen = metrics;
    if (!height || height < 1) break;
    // When six columns fit, keep room for two full rows (twelve games).
    const rowsToFit = columns >= MAX_COLUMNS ? SCREEN_ROWS : Math.ceil(n / columns);
    const pageH = estimatePageHeight(cardW, columns, n, density, titleSize, chrome, rowsToFit);
    if (pageH <= height) break;
  }
  return chosen;
}

/** Space kept clear after the buttons on the header row. */
const HEADER_GAP = 12;

/**
 * The header row has the buttons on the left and the language chips on the right.
 * `chipsW` is the width of the chips, `withWordW` that of the chips with the word "Language"
 * before them. On a phone the word goes first; only then are the buttons shrunk to fit.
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

/** One profile picture at the top, with its name and "Online" under it. */
export const FACE_W = 64;
export const FACE_H = 76;

/**
 * The profile pictures go left of the centred title, where they take no height from the cards.
 * When fewer than four fit there, as on a phone, they get a row of their own.
 */
export function facesFit(contentW: number, titleW: number): { beside: boolean; count: number } {
  const beside = Math.floor(((contentW - titleW) / 2 - HEADER_GAP) / FACE_W);
  if (beside >= 4) return { beside: true, count: beside };
  return { beside: false, count: Math.max(1, Math.floor(contentW / FACE_W)) };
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
