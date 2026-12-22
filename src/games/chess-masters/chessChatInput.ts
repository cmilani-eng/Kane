/**
 * Chess Masters — typing to the bot on a phone or tablet.
 *
 * The chat box in the HUD is drawn on the canvas, so it has no keyboard of its own: a physical
 * keyboard types into it, but a touch screen never shows one. Tapping the box opens this small bar
 * instead: a real text input with a Send button, docked just above the on-screen keyboard (it
 * follows the visual viewport, which shrinks or pans when the keyboard opens). What is typed is
 * copied into the same draft the canvas box shows, so closing the bar keeps the text.
 *
 * Focus has to happen inside the tap itself or phones will not show the keyboard, and Phaser hands
 * out pointer events a frame later. So the scene listens for the raw `touchend` and uses the
 * helpers below to tell whether the finger was on the box.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts, and src/games/movie-animator/MovieAnimatorScene.ts
 * (the same bar, for typing a speech bubble)
 * Tested by: src/games/chess-masters/chessChatInput.test.ts (the maths; the bar is checked in a browser)
 */
import { HUB_FONT } from '../../presentation/ui/hubCardArt';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const pointInBox = (x: number, y: number, box: Box): boolean =>
  x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** A point on the page (CSS pixels) in the game's own coordinates; null if the canvas has no size. */
export function toGamePoint(
  clientX: number,
  clientY: number,
  canvas: { left: number; top: number; width: number; height: number },
  game: { width: number; height: number },
): { x: number; y: number } | null {
  if (canvas.width <= 0 || canvas.height <= 0) return null;
  return {
    x: ((clientX - canvas.left) * game.width) / canvas.width,
    y: ((clientY - canvas.top) * game.height) / canvas.height,
  };
}

/** The top edge for a bar of `barHeight`, so it sits on the bottom of the visible part of the page. */
export function dockTop(viewport: { offsetTop: number; height: number }, barHeight: number): number {
  return Math.max(0, viewport.offsetTop + viewport.height - barHeight);
}

export interface ChatBarCallbacks {
  /** The text in the bar changed. */
  onType(value: string): void;
  /** Send was pressed (or Enter). The caller sends it and closes the bar. */
  onSend(value: string): void;
}

export interface ChatBarText {
  placeholder: string;
  sendLabel: string;
}

const INK = '#f5f8ff';
/** The height of one row of text in a box that grows. */
const LINE_PX = 22;
const EDGE = 'rgba(123,224,255,0.45)';

export class ChatInputBar {
  private bar: HTMLDivElement | null = null;
  private input: HTMLInputElement | HTMLTextAreaElement | null = null;
  private send: HTMLButtonElement | null = null;
  /** How much of the limit is used, shown beside a box that grows. */
  private count: HTMLSpanElement | null = null;
  private opened = false;

  constructor(
    private readonly callbacks: ChatBarCallbacks,
    private readonly maxLength: number,
    /** More than 1 makes the box grow, up to this many rows, as a long line is typed. */
    private readonly rows = 1,
  ) {}

  get isOpen(): boolean {
    return this.opened;
  }

  /** Show the bar with `value` in it and ask for the keyboard. Call this from inside the tap. */
  open(value: string, text: ChatBarText): void {
    if (typeof document === 'undefined') return;
    const { bar, input, send } = this.ensure();
    input.placeholder = text.placeholder;
    input.setAttribute('aria-label', text.placeholder);
    send.textContent = text.sendLabel;
    if (!this.opened) input.value = value;
    bar.style.alignItems = this.rows > 1 ? 'flex-end' : 'center';
    bar.style.display = 'flex';
    this.opened = true;
    this.fit();
    this.watch(true);
    input.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.watch(false);
    if (this.bar) this.bar.style.display = 'none';
    this.input?.blur();
  }

  destroy(): void {
    this.close();
    this.bar?.remove();
    this.bar = null;
    this.input = null;
    this.send = null;
    this.count = null;
  }

  private ensure(): { bar: HTMLDivElement; input: HTMLInputElement | HTMLTextAreaElement; send: HTMLButtonElement } {
    if (this.bar && this.input && this.send) return { bar: this.bar, input: this.input, send: this.send };

    const bar = document.createElement('div');
    bar.setAttribute('data-chess-chat-bar', '');
    Object.assign(bar.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '100%',
      display: 'none',
      alignItems: 'center',
      gap: '8px',
      boxSizing: 'border-box',
      padding: '8px 10px calc(8px + env(safe-area-inset-bottom, 0px))',
      background: '#0b1830',
      borderTop: `1px solid ${EDGE}`,
      zIndex: '2147483000',
    } satisfies Partial<CSSStyleDeclaration>);

    const input = document.createElement(this.rows > 1 ? 'textarea' : 'input');
    if (input instanceof HTMLInputElement) input.type = 'text';
    else Object.assign(input.style, { resize: 'none', lineHeight: `${LINE_PX}px` });
    if (input instanceof HTMLTextAreaElement) input.rows = 1;
    input.maxLength = this.maxLength;
    input.autocomplete = 'off';
    input.autocapitalize = 'sentences';
    input.spellcheck = false;
    input.enterKeyHint = 'send';
    // 16px or more: Safari zooms the page in when an input smaller than that takes focus.
    Object.assign(input.style, {
      flex: '1',
      minWidth: '0',
      font: `600 16px ${HUB_FONT}`,
      color: INK,
      background: '#10233f',
      border: `1px solid ${EDGE}`,
      borderRadius: '12px',
      padding: '10px 12px',
      outline: 'none',
    } satisfies Partial<CSSStyleDeclaration>);

    const send = document.createElement('button');
    send.type = 'button';
    Object.assign(send.style, {
      font: `900 13px ${HUB_FONT}`,
      color: INK,
      background: '#2a6a90',
      border: '1px solid #7be0ff',
      borderRadius: '12px',
      padding: '11px 16px',
      cursor: 'pointer',
      textTransform: 'uppercase',
    } satisfies Partial<CSSStyleDeclaration>);

    input.addEventListener('input', () => {
      this.fit();
      this.callbacks.onType(input.value);
    });
    // Keys typed here are for this box: the game's own key handling (Esc to pause, Phaser's key
    // captures) must not see them.
    for (const type of ['keydown', 'keyup', 'keypress'] as const) {
      input.addEventListener(type, (raw: Event) => {
        const event = raw as KeyboardEvent;
        event.stopPropagation();
        if (type !== 'keydown') return;
        if (event.key === 'Enter') {
          event.preventDefault();
          this.submit();
        } else if (event.key === 'Escape') {
          this.close();
        }
      });
    }
    // Tapping the bar's own text or edge is not a reason to close it; leaving the input is.
    input.addEventListener('blur', () => this.close());
    // Keep the focus in the input while Send is pressed, or the bar would close before the click.
    send.addEventListener('mousedown', (event) => event.preventDefault());
    send.addEventListener('click', () => this.submit());

    if (this.rows > 1) {
      // The counter sits over the Send button, where the eye already goes.
      const side = document.createElement('div');
      Object.assign(side.style, { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' });
      const count = document.createElement('span');
      count.setAttribute('aria-live', 'polite');
      count.style.font = `700 12px ${HUB_FONT}`;
      side.append(count, send);
      bar.append(input, side);
      this.count = count;
    } else {
      bar.append(input, send);
    }
    document.body.append(bar);
    this.bar = bar;
    this.input = input;
    this.send = send;
    return { bar, input, send };
  }

  /** Grows a many-row box to fit what is typed, then keeps the bar on the keyboard's top edge. */
  private fit(): void {
    const input = this.input;
    if (input instanceof HTMLTextAreaElement) {
      input.style.height = 'auto';
      // Padding and border, 22px in all, sit outside the rows of text.
      input.style.height = `${Math.min(input.scrollHeight + 2, this.rows * LINE_PX + 22)}px`;
    }
    if (this.count && input) {
      const used = input.value.length;
      this.count.textContent = `${used}/${this.maxLength}`;
      // Amber for the last tenth, red at the limit.
      this.count.style.color = used >= this.maxLength ? '#ff6b6b' : used >= this.maxLength * 0.9 ? '#ffd23f' : '#9fb6d4';
    }
    this.place();
  }

  private submit(): void {
    const value = this.input?.value ?? '';
    if (!value.trim()) return;
    this.callbacks.onSend(value);
  }

  /** Sit on the bottom of the part of the page that is still visible (above the keyboard). */
  private readonly place = (): void => {
    if (!this.bar) return;
    const viewport = window.visualViewport;
    const view = viewport
      ? { offsetTop: viewport.offsetTop, offsetLeft: viewport.offsetLeft, width: viewport.width, height: viewport.height }
      : { offsetTop: 0, offsetLeft: 0, width: window.innerWidth, height: window.innerHeight };
    this.bar.style.left = `${view.offsetLeft}px`;
    this.bar.style.width = `${view.width}px`;
    this.bar.style.top = `${dockTop(view, this.bar.offsetHeight)}px`;
  };

  private watch(on: boolean): void {
    const viewport = window.visualViewport;
    const method = on ? 'addEventListener' : 'removeEventListener';
    viewport?.[method]('resize', this.place);
    viewport?.[method]('scroll', this.place);
    window[method]('resize', this.place);
  }
}
