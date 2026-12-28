/**
 * The scoreboard sheet — a DOM dialog over the game picker (so the table can be read by screen
 * readers and scrolls on a phone): visitors, games played and the top score for each game.
 * It never shows a number it did not get: while the scoreboard is switched off, or cannot be
 * reached, it says so instead of showing zeros.
 *
 * Called by: ../scenes/GamePickerScene.ts. Reads: ../../scoreboard, GAME_REGISTRY, i18n.
 */
import { GAME_REGISTRY } from '../../games/registry';
import { getLocale, subscribeLocale, t, type MessageKey } from '../../i18n';
import { loadScoreboard, type ScoreboardState } from '../../scoreboard/scoreboard';
import { scoreRows, type ScoreRow } from '../../scoreboard/scoreboardRules';

const ROOT_ID = 'kane-scoreboard';
const TITLE_ID = 'kane-scoreboard-title';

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
const RETRY = [
  'mt-3 min-h-11 cursor-pointer rounded-[14px] border-none bg-[#7be0ff] px-6 text-sm font-black uppercase',
  'text-[#06121f] shadow-[0_5px_0_#328da8] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white',
].join(' ');
const MESSAGE = 'px-1 py-6 text-center text-[15px]/relaxed text-[#bdcce0]';
const HEAD_CELL = 'px-1.5 pb-1.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#8fa7c2] sm:px-2';
const CELL = 'border-t border-white/10 px-1.5 py-2 align-top sm:px-2';

const NOTES: readonly MessageKey[] = [
  'board.about.visitors',
  'board.about.plays',
  'board.about.scores',
  'board.about.since',
  'board.about.trust',
  'board.about.saved',
];

/** How often an open sheet reloads totals so a finished run shows without closing it. */
export const SCOREBOARD_POLL_MS = 4000;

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

type SheetState = ScoreboardState | { readonly kind: 'loading' };

/** Asks for the totals and shows the answer. Kept apart from the sheet so it can be tested without a page. */
export function createRefresh(
  load: () => Promise<ScoreboardState>,
  show: (state: SheetState) => void,
): (mode: 'full' | 'silent') => Promise<void> {
  let shown: SheetState = { kind: 'loading' };
  let request = 0;
  let waiting = false;
  const set = (state: SheetState): void => {
    shown = state;
    show(state);
  };
  return async (mode) => {
    // An answer can take longer than the gap between polls. Asking again would throw it away.
    if (mode === 'silent' && waiting) return;
    const asked = ++request;
    waiting = true;
    if (mode === 'full') set({ kind: 'loading' });
    const answer = await load();
    if (asked !== request) return;
    waiting = false;
    // A failed poll leaves the sheet as it is: the last numbers, or the error and its button.
    if (mode === 'silent' && (answer.kind === 'error' || JSON.stringify(answer) === JSON.stringify(shown))) return;
    set(answer);
  };
}

export interface ScoreboardPanel {
  close(): void;
}

export interface ScoreboardPanelOptions {
  /** Called once, however the sheet is closed. */
  onClose: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function scoreCell(row: ScoreRow, number: Intl.NumberFormat): HTMLTableCellElement {
  const cell = el('td', CELL);
  if (row.records) {
    const list = el('dl', 'm-0 grid grid-cols-[auto_auto] justify-start gap-x-2 text-[12px]/relaxed');
    for (const board of row.records) {
      const played = board.wins + board.losses;
      const value = el('dd', 'm-0 text-right font-extrabold tabular-nums text-[#ffe28a]');
      if (played === 0) {
        const dash = el('span', 'text-[#8fa7c2]', '—');
        dash.setAttribute('aria-hidden', 'true');
        value.append(dash, el('span', 'sr-only', t('board.noScoreYet')));
      } else {
        const lostPct = Math.round((board.losses / played) * 100);
        value.textContent = t('board.recordLine', {
          wins: number.format(board.wins),
          losses: number.format(board.losses),
          pct: number.format(lostPct),
        });
      }
      list.append(el('dt', 'text-[11px]/relaxed text-[#bdcce0]', t(board.label)), value);
    }
    cell.append(list);
    return cell;
  }
  if (!row.boards) {
    cell.append(el('span', 'text-[12px]/snug text-[#8fa7c2]', row.why ? t(row.why) : ''));
    return cell;
  }
  if (row.boards.every((board) => board.best === null)) {
    cell.append(el('span', 'text-[12px]/snug text-[#bdcce0]', t('board.noScoreYet')));
    return cell;
  }
  const list = el('dl', 'm-0 grid grid-cols-[auto_auto] justify-start gap-x-2 text-[12px]/relaxed');
  for (const board of row.boards) {
    const value = el('dd', 'm-0 text-right font-extrabold tabular-nums text-[#ffe28a]');
    if (board.best === null) {
      const dash = el('span', 'text-[#8fa7c2]', '—');
      dash.setAttribute('aria-hidden', 'true');
      value.append(dash, el('span', 'sr-only', t('board.noScoreYet')));
    } else {
      value.textContent = number.format(board.best);
    }
    list.append(el('dt', 'text-[11px]/relaxed text-[#bdcce0]', t(board.label)), value);
  }
  cell.append(list);
  return cell;
}

function totalsView(state: Extract<ScoreboardState, { kind: 'ready' }>): Node[] {
  const number = new Intl.NumberFormat(getLocale());
  const nodes: Node[] = [];
  if (state.testData) {
    nodes.push(
      el(
        'p',
        'mt-2 mb-0 rounded-lg border border-dashed border-[#ffe28a]/70 bg-[#ffe28a]/10 px-3 py-1.5 text-[12px]/snug font-bold text-[#ffe28a]',
        t('board.testData'),
      ),
    );
  }

  const visitors = el('p', 'my-3 flex items-baseline justify-center gap-2.5 rounded-2xl bg-white/6 px-3 py-2.5');
  visitors.dataset.stat = 'visitors';
  visitors.append(
    el('span', 'text-3xl font-black tabular-nums text-[#7be0ff]', number.format(state.totals.visitors)),
    el('span', 'text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#bdcce0]', t('board.visitors')),
  );
  nodes.push(visitors);

  const table = el('table', 'w-full border-collapse text-left text-[13px] sm:text-sm');
  table.setAttribute('aria-labelledby', TITLE_ID);
  const head = el('tr');
  for (const [key, extra] of [
    ['board.game', ''],
    ['board.plays', 'text-right'],
    ['board.result', ''],
  ] as const) {
    const cell = el('th', `${HEAD_CELL} ${extra} align-bottom`, t(key));
    cell.scope = 'col';
    head.append(cell);
  }
  const body = el('tbody');
  for (const row of scoreRows(GAME_REGISTRY, state.totals)) {
    const line = el('tr');
    line.dataset.game = row.game;
    const name = el('th', `${CELL} font-extrabold`, t(row.title));
    name.scope = 'row';
    line.append(
      name,
      el('td', `${CELL} text-right font-extrabold tabular-nums`, number.format(row.plays)),
      scoreCell(row, number),
    );
    body.append(line);
  }
  const thead = el('thead');
  thead.append(head);
  table.append(thead, body);
  nodes.push(table);

  const notes = el('ul', 'mt-3 mb-0 list-disc space-y-1 pl-4 text-[11px]/snug text-[#8fa7c2]');
  for (const key of NOTES) notes.append(el('li', '', t(key)));
  nodes.push(notes);
  return nodes;
}

export function showScoreboardPanel({ onClose }: ScoreboardPanelOptions): ScoreboardPanel {
  document.getElementById(ROOT_ID)?.remove();

  const root = el('div', ROOT);
  root.id = ROOT_ID;
  const centre = el('div', CENTRE);
  const card = el('div', CARD);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', TITLE_ID);
  // The dialog itself takes the focus: a focused button would be pressed by the key that opened it.
  card.tabIndex = -1;

  const header = el('div', 'flex items-center justify-between gap-3');
  const title = el('h2', 'm-0 text-2xl font-black tracking-tight sm:text-[28px]');
  title.id = TITLE_ID;
  const closeButton = el('button', CLOSE, '×');
  closeButton.type = 'button';
  header.append(title, closeButton);

  const content = el('div');
  content.setAttribute('aria-live', 'polite');
  card.append(header, content);
  centre.append(card);
  root.append(centre);

  let state: SheetState = { kind: 'loading' };
  let closed = false;
  let pollTimer = 0;

  function render(): void {
    title.textContent = t('board.title');
    closeButton.setAttribute('aria-label', t('board.close'));
    root.dataset.state = state.kind;
    if (state.kind === 'ready') {
      content.replaceChildren(...totalsView(state));
      return;
    }
    const key = state.kind === 'loading' ? 'board.loading' : state.kind === 'off' ? 'board.off' : 'board.error';
    const box = el('div', MESSAGE);
    box.append(el('p', 'm-0', t(key)));
    if (state.kind === 'error') {
      const retry = el('button', RETRY, t('board.retry'));
      retry.type = 'button';
      retry.addEventListener('click', () => {
        card.focus(); // the button is about to go
        void refresh('full');
      });
      box.append(retry);
    }
    content.replaceChildren(box);
  }

  const refresh = createRefresh(loadScoreboard, (next) => {
    if (closed) return;
    state = next;
    render();
  });

  function onVisibility(): void {
    if (document.visibilityState === 'visible') void refresh('silent');
  }

  // Keys stop here, so the picker underneath does not act on them. Tab stays inside the dialog.
  function onKey(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const stops = [...card.querySelectorAll('button')];
    const at = stops.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.shiftKey ? -1 : 1;
    const next = at < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (at + step + stops.length) % stops.length;
    stops[next]?.focus();
  }

  const unsubscribe = subscribeLocale(render);

  function close(): void {
    if (closed) return;
    closed = true;
    window.clearInterval(pollTimer);
    unsubscribe();
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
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
  document.addEventListener('visibilitychange', onVisibility);
  pollTimer = window.setInterval(() => void refresh('silent'), SCOREBOARD_POLL_MS);

  document.body.append(root);
  card.focus();
  void refresh('full');

  return { close };
}
