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
import { el, openHubSheet, sheetTitleId, type HubSheet, type HubSheetOptions } from './hubSheet';

const ROOT_ID = 'kane-scoreboard';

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
  table.setAttribute('aria-labelledby', sheetTitleId(ROOT_ID));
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

export function showScoreboardPanel({ onClose }: HubSheetOptions): HubSheet {
  const sheet = openHubSheet(ROOT_ID, 'board.title', () => {
    window.clearInterval(pollTimer);
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibility);
    onClose();
  });
  const { root, content } = sheet;
  content.setAttribute('aria-live', 'polite');
  let state: SheetState = { kind: 'loading' };

  function render(): void {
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
        sheet.focus(); // the button is about to go
        void refresh('full');
      });
      box.append(retry);
    }
    content.replaceChildren(box);
  }

  const refresh = createRefresh(loadScoreboard, (next) => {
    if (!root.isConnected) return;
    state = next;
    render();
  });

  function onVisibility(): void {
    if (document.visibilityState === 'visible') void refresh('silent');
  }

  const unsubscribe = subscribeLocale(render);
  document.addEventListener('visibilitychange', onVisibility);
  const pollTimer = window.setInterval(() => void refresh('silent'), SCOREBOARD_POLL_MS);
  void refresh('full');

  return sheet;
}
