/**
 * Chess Masters — the box you type into when you talk to the computer. A canvas cannot
 * take typed text, so this is a page element. It sits in the note beside the board when
 * that space is tall enough, and at the bottom centre otherwise. Hidden while a menu is up.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 */
import { t } from '../../i18n';

export interface TalkDockOptions {
  title: string;
  hint: string;
  onSend: (text: string) => void;
  onClose: () => void;
}

const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

export class ChessTalkDock {
  private readonly root: HTMLDivElement;
  private readonly log: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private visible = false;
  private lines = 0;

  constructor(parent: HTMLElement, options: TalkDockOptions) {
    const root = document.createElement('div');
    root.style.cssText = [
      'position:fixed',
      'z-index:40',
      'left:50%',
      'bottom:16px',
      'transform:translateX(-50%)',
      'width:min(440px,calc(100vw - 24px))',
      'display:none',
      'flex-direction:column',
      'gap:8px',
      'padding:12px',
      'border-radius:16px',
      'background:#0c1628',
      'border:1px solid rgba(255,210,63,0.55)',
      'box-shadow:0 16px 40px rgba(0,0,0,0.45)',
      'overflow:hidden',
      'color:#f4f7fb',
      `font-family:${FONT}`,
    ].join(';');

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;gap:8px;min-height:48px';
    const title = document.createElement('div');
    title.textContent = options.title;
    title.style.cssText = 'flex:1;font-weight:800;font-size:15px;color:#ffd23f';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('chess.talk.close');
    close.style.cssText = buttonStyle(false);
    close.addEventListener('click', () => options.onClose());
    head.append(title, close);

    const log = document.createElement('div');
    log.style.cssText = 'flex:1;min-height:0;max-height:120px;overflow:auto;display:flex;flex-direction:column;gap:6px;font-size:14px;line-height:1.35';
    const hint = document.createElement('div');
    hint.textContent = options.hint;
    hint.style.color = '#9fb4c9';
    log.append(hint);

    const form = document.createElement('form');
    form.style.cssText = 'display:flex;gap:8px';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 80;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'send';
    input.placeholder = t('chess.talk.placeholder');
    input.setAttribute('aria-label', t('chess.talk.placeholder'));
    input.style.cssText = [
      'flex:1',
      'min-width:0',
      'height:48px',
      'border-radius:12px',
      'border:1px solid rgba(123,224,255,0.45)',
      'background:#0a1220',
      'color:#f4f7fb',
      'padding:0 12px',
      'font-size:16px',
      `font-family:${FONT}`,
    ].join(';');
    const send = document.createElement('button');
    send.type = 'submit';
    send.textContent = t('chess.talk.send');
    send.style.cssText = buttonStyle(true);
    form.append(input, send);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value.trim().replace(/\s+/g, ' ').slice(0, 80);
      if (!text) return;
      input.value = '';
      options.onSend(text);
    });

    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      options.onClose();
    });

    root.append(head, log, form);
    parent.append(root);
    this.root = root;
    this.log = log;
    this.titleEl = title;
    this.input = input;
  }

  setTitle(title: string): void {
    this.titleEl.textContent = title;
  }

  setVisible(on: boolean): void {
    const opened = on && !this.visible;
    this.visible = on;
    this.root.style.display = on ? 'flex' : 'none';
    if (opened) this.input.focus({ preventScroll: true });
    else if (!on) this.input.blur();
  }

  /**
   * Sit in a hole on the page (the note beside the board) when there is room.
   * Otherwise rest at the bottom centre, clear of the edges.
   */
  place(box: { left: number; top: number; width: number; height: number } | null): void {
    this.log.style.maxHeight = box ? '220px' : '120px';
    if (!box) {
      this.root.style.left = '50%';
      this.root.style.top = 'auto';
      this.root.style.bottom = '16px';
      this.root.style.transform = 'translateX(-50%)';
      this.root.style.width = 'min(440px, calc(100vw - 24px))';
      this.root.style.maxHeight = 'none';
      return;
    }
    this.root.style.transform = 'none';
    this.root.style.bottom = 'auto';
    this.root.style.left = `${Math.round(box.left)}px`;
    this.root.style.top = `${Math.round(box.top)}px`;
    this.root.style.width = `${Math.round(box.width)}px`;
    this.root.style.maxHeight = `${Math.round(box.height)}px`;
  }

  isVisible(): boolean {
    return this.visible;
  }

  /** One thing you said, then the computer's answer, newest at the bottom. */
  add(you: string, bot: string): void {
    if (this.lines === 0) this.log.textContent = '';
    this.log.append(this.line(t('chess.talk.you'), you, '#9fb4c9'), this.line(t('chess.talk.bot'), bot, '#ffd23f'));
    this.lines += 1;
    while (this.lines > 8 && this.log.firstChild) {
      this.log.firstChild.remove();
      this.log.firstChild?.remove();
      this.lines -= 1;
    }
    this.log.scrollTop = this.log.scrollHeight;
  }

  destroy(): void {
    this.root.remove();
    this.visible = false;
  }

  private line(who: string, text: string, color: string): HTMLDivElement {
    const row = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = `${who}: `;
    name.style.cssText = `font-weight:800;color:${color}`;
    const body = document.createElement('span');
    body.textContent = text;
    row.append(name, body);
    return row;
  }
}

function buttonStyle(primary: boolean): string {
  const face = primary ? 'background:#7be0ff;color:#082033' : 'background:#21406a;color:#f4f7fb';
  return [
    face,
    'min-width:72px',
    'height:48px',
    'padding:0 14px',
    'border:0',
    'border-radius:12px',
    'font-weight:800',
    'font-size:14px',
    `font-family:${FONT}`,
    'cursor:pointer',
  ].join(';');
}
