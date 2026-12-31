/**
 * The dialog over the game picker that the scoreboard, profile, suggestion and admin sheets share:
 * a DOM card with a title, a close button, a focus trap and nothing leaking through to Phaser.
 */
import { subscribeLocale, t, type MessageKey } from '../../i18n';

const ROOT = 'fixed inset-0 z-[10000] touch-pan-y overflow-y-auto overscroll-contain bg-kane-scrim font-sans';
const CENTRE = 'flex min-h-full items-center justify-center p-3';
const CARD = [
  'box-border w-[min(640px,100%)] rounded-[24px] border border-[#ffd23f]/45',
  'bg-[linear-gradient(145deg,#12253c,#081221)] px-4 pt-3 pb-4 text-[#f5f8ff] outline-none',
  'shadow-[0_24px_80px_rgba(0,0,0,0.45)] sm:px-6 sm:pt-4 sm:pb-5',
].join(' ');
const CLOSE = [
  'flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border-none bg-white/10',
  'text-2xl leading-none text-[#f5f8ff] hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-[#7be0ff]',
].join(' ');

const BUTTON = [
  'min-h-11 cursor-pointer rounded-xl border-none px-4 text-sm font-extrabold hover:brightness-110',
  'focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50',
].join(' ');
export const SHEET_PRIMARY = `${BUTTON} bg-[#9dff6a] text-[#06121f]`;
export const SHEET_PLAIN = `${BUTTON} bg-white/12 text-[#f5f8ff]`;
export const SHEET_DANGER = `${BUTTON} bg-[#ff6b76] text-[#2a0509]`;
export const SHEET_INPUT = [
  'box-border min-h-11 w-full rounded-xl border border-white/25 bg-[#0a1220] px-3 text-base text-[#f5f8ff]',
  'focus:outline-2 focus:outline-[#7be0ff]',
].join(' ');
export const SHEET_HEADING = 'mt-5 mb-2 text-base font-black text-[#ffe28a]';
export const SHEET_NOTE = 'my-2 text-[13px]/snug text-[#bdcce0]';

/** The bar in inviteNotice.ts: the picker sends Tab there. */
export const INVITE_NOTICE_ID = 'kane-invite';

/** The events Phaser also listens for on the whole window. */
const PHASER_WINDOW_EVENTS = ['mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel', 'wheel'] as const;

/**
 * Stops presses at the sheet. Phaser listens for them on the window too, and works out what
 * was pressed from the position alone, so a press on the sheet would also press whatever
 * game card lies under it, and start that game.
 */
export function keepFromPhaser(sheet: Pick<EventTarget, 'addEventListener'>): void {
  for (const type of PHASER_WINDOW_EVENTS) {
    sheet.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** A button that waits for `onClick` before it can be pressed again. */
export function sheetButton(label: string, className: string, onClick: () => unknown): HTMLButtonElement {
  const button = el('button', className, label);
  button.type = 'button';
  button.addEventListener('click', () => {
    button.disabled = true;
    void Promise.resolve(onClick()).finally(() => {
      button.disabled = false;
    });
  });
  return button;
}

export interface HubSheet {
  readonly root: HTMLElement;
  readonly content: HTMLElement;
  focus(): void;
  close(): void;
}

export interface HubSheetOptions {
  /** Called once, however the sheet is closed. */
  onClose: () => void;
}

export const sheetTitleId = (id: string): string => `${id}-title`;

export function openHubSheet(id: string, title: MessageKey, onClose: () => void): HubSheet {
  document.getElementById(id)?.remove();

  const root = el('div', ROOT);
  root.id = id;
  const centre = el('div', CENTRE);
  const card = el('div', CARD);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', sheetTitleId(id));
  // The dialog itself takes the focus: a focused button would be pressed by the key that opened it.
  card.tabIndex = -1;

  const header = el('div', 'flex items-center justify-between gap-3');
  const heading = el('h2', 'm-0 text-2xl font-black tracking-tight sm:text-[28px]');
  heading.id = sheetTitleId(id);
  const closeButton = el('button', CLOSE, '×');
  closeButton.type = 'button';
  header.append(heading, closeButton);

  const content = el('div');
  card.append(header, content);
  centre.append(card);
  root.append(centre);

  const label = (): void => {
    heading.textContent = t(title);
    closeButton.setAttribute('aria-label', t('board.close'));
  };
  label();
  const unsubscribe = subscribeLocale(label);

  // Keys stop here, so the picker underneath does not act on them. Tab stays inside the dialog.
  function onKey(event: KeyboardEvent): void {
    event.stopPropagation();
    // The login sheet can open on top of this one: its keys are its own.
    if (event.target instanceof Node && event.target !== document.body && !root.contains(event.target)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const stops = [...card.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea')];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const step = event.shiftKey ? -1 : 1;
    const next = at < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (at + step + stops.length) % stops.length;
    stops[next]?.focus();
  }

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    unsubscribe();
    document.removeEventListener('keydown', onKey);
    root.remove();
    onClose();
  }

  keepFromPhaser(root);
  closeButton.addEventListener('click', close);
  // A press on the dimmed page around the sheet closes it; one that starts inside does not.
  let pressedOutside = false;
  root.addEventListener('pointerdown', (event) => {
    pressedOutside = event.target === root || event.target === centre;
  });
  root.addEventListener('click', (event) => {
    if (pressedOutside && (event.target === root || event.target === centre)) close();
  });
  document.addEventListener('keydown', onKey);

  document.body.append(root);
  card.focus();

  return { root, content, focus: () => card.focus(), close };
}
