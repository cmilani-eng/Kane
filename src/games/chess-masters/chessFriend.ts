/**
 * Chess Masters — a game against a friend in another browser. Both play the same game from the same
 * seed, so only what a player does is sent: the host's choice of mode, each side's upgrades, every
 * action, and an end the rules cannot see (resigning, the clock, leaving). The host is the player who
 * invited, and picks the mode of every game; the colours change over each time.
 *
 * No Phaser and no Firebase here, so the whole flow is tested. friendTable.ts carries the messages.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessFriend.test.ts
 */
import { t } from '../../i18n';
import type { GamePanelButton } from '../../presentation/ui/gamePanel';
import { TIME_CONTROLS, type TimeControlId } from './chessClock';
import { BLACK, SHOP_POWERS, WHITE, otherColor, type Action, type Color } from './chessCore';
import { MODES, type EndReason, type Mode, type Outcome } from './chessMatch';
import { freshSetup, type ChessMenus, type GameSetup, type MenuHost, type Picks } from './chessMenus';
import type { Table, TableEvents } from '../../networking/friendTable';
import { endReason, endTitle, modeName } from './chessText';
import { DRAFT_BUDGET, UPGRADE_IDS, costOf, stockCost } from './chessUpgrades';

export interface FriendGame {
  mode: Mode;
  seed: number;
  hostColor: Color;
  blitz: TimeControlId;
}

/** `g` counts the games at this table, so a late message for the last one is not played in the next. */
export type FriendMessage = { g: number } & (
  | { new: FriendGame }
  | { picks: Picks }
  /** In Blitz, `ms` is what the player's own clock says after it. */
  | { action: Action; ms?: number }
  | { over: Outcome }
  | { bye: true }
);

const SENT_ENDS: readonly EndReason[] = ['resign', 'timeout', 'timeout-draw', 'left'];
/** A connection that is back within this long has cost nothing. */
export const AWAY_MS = 20_000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isColor = (value: unknown): value is Color => value === WHITE || value === BLACK;

function isGame(value: unknown): value is FriendGame {
  return (
    isObject(value) &&
    MODES.includes(value.mode as Mode) &&
    Number.isInteger(value.seed) &&
    isColor(value.hostColor) &&
    TIME_CONTROLS.includes(value.blitz as TimeControlId)
  );
}

function isPicks(value: unknown): value is Picks {
  if (!isObject(value) || !Array.isArray(value.ids) || !isObject(value.powers)) return false;
  const { ids, powers } = value as unknown as Picks;
  return (
    ids.every((id, i) => UPGRADE_IDS.includes(id) && ids.indexOf(id) === i) &&
    SHOP_POWERS.every((kind) => Number.isInteger(powers[kind]) && powers[kind] >= 0) &&
    costOf(ids) + stockCost(powers) <= DRAFT_BUDGET
  );
}

/** What the friend's browser sent, or null if it makes no sense. The rules of chess check the actions. */
export function readMessage(raw: unknown): FriendMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!isObject(value) || !Number.isInteger(value.g)) return null;
  const { new: game, picks, action, ms, over, bye } = value;
  const g = value.g as number;
  if (bye === true) return { g, bye };
  if (isGame(game)) return { g, new: game };
  if (isPicks(picks)) return { g, picks };
  if (isObject(action)) return { g, action: action as unknown as Action, ms: Number.isFinite(ms) ? Math.max(0, ms as number) : undefined };
  if (isObject(over) && SENT_ENDS.includes(over.reason as EndReason) && (over.winner === null || isColor(over.winner))) {
    return { g, over: { winner: over.winner, reason: over.reason as EndReason } };
  }
  return null;
}

/** What the table needs from the scene. */
export interface TableHost extends MenuHost {
  /** The friend's action. False if the rules do not allow it. */
  play(action: Action, ms?: number): boolean;
  /** Ends the game on the board. False if none is being played. */
  end(outcome: Outcome): boolean;
  /** Takes the board away. */
  clear(): void;
  /** Something about the friend changed: draw the board, or the box over it, again. */
  refresh(): void;
  /** This player has had enough. */
  leaveTable(): void;
}

export class FriendTable {
  /** This player invited the friend. */
  host = false;
  /** The friend's connection has dropped. They may still come back. */
  lost = false;
  private name = '';
  /** There is no friend here any more. */
  private closed = false;
  private onBoard = false;
  private g = 0;
  private hostColor: Color = WHITE;
  private setup: GameSetup = freshSetup();
  private picks: Partial<Record<Color, Picks>> = {};
  private awayTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly scene: TableHost;
  private readonly menus: ChessMenus;
  private readonly table: Table;

  constructor(code: string | null, scene: TableHost, menus: ChessMenus, connect: (code: string | null, events: TableEvents) => Table) {
    this.scene = scene;
    this.menus = menus;
    this.info(t(code ? 'chess.friend.joining' : 'chess.friend.waiting'));
    this.table = connect(code, {
      failed: (reason) => {
        this.closed = true;
        this.info(t(reason));
      },
      seated: (name, host) => {
        this.name = name;
        this.host = host;
        scene.sound('ability');
        if (host) this.pickMode();
        else this.info(t('chess.friend.picking', { name }));
      },
      message: (raw) => this.receive(readMessage(raw)),
      present: (here) => this.present(here),
    });
  }

  tell(message: { new: FriendGame } | { picks: Picks } | { action: Action; ms?: number } | { over: Outcome } | { bye: true }): void {
    this.table.send(JSON.stringify({ g: this.g, ...message }));
  }

  leave(): void {
    if (!this.closed) this.tell({ bye: true });
    this.close();
  }

  // ---------------------------------------------------------------- between games

  private get leaveKey(): GamePanelButton {
    return { label: t('lobby.leave').toLocaleUpperCase(), onClick: () => this.scene.leaveTable() };
  }

  private info(copy: string): void {
    this.scene.open({ pill: t('chess.friend.pill'), title: t('chess.friend.title'), copy, buttons: [this.leaveKey] });
  }

  private clearBoard(): void {
    if (this.onBoard) this.scene.clear();
    this.onBoard = false;
  }

  /** The host's box before every game. */
  private pickMode(): void {
    this.clearBoard();
    const { blitz } = this.scene.progress();
    this.scene.open({
      pill: t('chess.friend.pill'),
      title: t('chess.friend.title'),
      copy: t('chess.friend.pick', { name: this.name }),
      chain: t('chess.modes.list'),
      buttons: [
        ...MODES.map((mode) => ({ label: modeName(mode), choice: true, onClick: () => this.deal(mode) })),
        {
          label: `${modeName('blitz')} · ${t('chess.clock.button', { time: t(`chess.time.${blitz}`) })}`,
          newRow: true,
          onClick: () => {
            this.scene.remember({ blitz: TIME_CONTROLS[(TIME_CONTROLS.indexOf(blitz) + 1) % TIME_CONTROLS.length]! });
            this.pickMode();
          },
        },
        this.leaveKey,
      ],
    });
  }

  private deal(mode: Mode): void {
    this.hostColor = this.g ? otherColor(this.hostColor) : ((this.scene.seed() & 1) as Color);
    const game: FriendGame = { mode, seed: this.scene.seed(), hostColor: this.hostColor, blitz: this.scene.progress().blitz };
    this.g++;
    this.tell({ new: game });
    this.begin(game);
  }

  private begin({ mode, seed, hostColor, blitz }: FriendGame): void {
    const human = this.host ? hostColor : otherColor(hostColor);
    this.setup = { ...freshSetup(), mode, vsComputer: false, human, friend: { name: this.name, seed, blitz } };
    this.picks = {};
    if (mode !== 'upgrades') return this.start();
    this.clearBoard();
    this.menus.friendPicks(human, (picks) => {
      this.picks[human] = picks;
      this.tell({ picks });
      this.startPicked();
    });
  }

  /** An Upgrades game starts once both have picked. */
  private startPicked(): void {
    const { [WHITE]: white, [BLACK]: black } = this.picks;
    if (!white || !black) return this.info(t('chess.friend.choosing', { name: this.name }));
    this.setup = { ...this.setup, upgrades: [[...white.ids], [...black.ids]], powers: [white.powers, black.powers] };
    this.start();
  }

  private start(): void {
    this.onBoard = true;
    this.scene.start(this.setup);
  }

  // ---------------------------------------------------------------- over the board

  showOver(outcome: Outcome, onBoard: () => void): void {
    const { name, closed, host } = this;
    let note: string | undefined;
    if (closed) note = outcome.reason === 'left' ? undefined : t('chess.friend.left', { name });
    else if (!host) note = t('chess.friend.again', { name });
    this.scene.open({
      pill: t('chess.over.pill'),
      title: endTitle(outcome, this.setup.human),
      copy: endReason(outcome, this.setup.human),
      note,
      buttons: [
        ...(host && !closed ? [{ label: t('chess.again'), primary: true, onClick: () => this.pickMode() }] : []),
        { label: t('chess.viewBoard'), onClick: onBoard },
        this.leaveKey,
      ],
    });
  }

  /** The menu during a game. It stops nothing: the friend is still playing. */
  showMenu(onResume: () => void, onResign: () => void): void {
    this.scene.open({
      pill: t('chess.pause.pill'),
      title: t('chess.friend.title'),
      copy: t('chess.friend.goesOn'),
      buttons: [
        { label: t('chess.resume'), primary: true, onClick: onResume },
        { label: t('chess.resign'), onClick: onResign },
        this.leaveKey,
      ],
    });
  }

  // ---------------------------------------------------------------- the friend

  private receive(message: FriendMessage | null): void {
    if (!message || this.closed) return;
    if ('bye' in message) return this.friendLeft();
    if ('new' in message) {
      if (this.host || message.g <= this.g) return;
      this.g = message.g;
      return this.begin(message.new);
    }
    if (message.g !== this.g) return;
    if ('picks' in message) {
      if (this.onBoard) return;
      this.picks[otherColor(this.setup.human)] = message.picks;
      if (this.picks[this.setup.human]) this.startPicked();
    } else if ('over' in message) {
      // This player was away too long, and the friend has gone.
      if (message.over.reason === 'left') this.closed = true;
      if (!this.scene.end(message.over)) this.scene.refresh();
      if (this.closed) this.close();
    } else if (!this.scene.play(message.action, message.ms)) {
      // Never expected: the two browsers run different rules, so there is no game to go on with.
      console.warn('[KANE] a friend’s chess move was refused', message.action);
      this.friendLeft();
    }
  }

  private present(here: boolean): void {
    clearTimeout(this.awayTimer);
    if (this.closed) return;
    this.lost = !here;
    if (!here) this.awayTimer = setTimeout(() => this.friendLeft(), AWAY_MS);
    if (this.onBoard) this.scene.refresh();
  }

  /** Whoever leaves a game loses it. */
  private friendLeft(): void {
    if (this.closed) return;
    this.closed = true;
    const over: Outcome = { winner: this.setup.human, reason: 'left' };
    if (!this.onBoard) this.info(t('chess.friend.left', { name: this.name }));
    else if (this.scene.end(over)) this.tell({ over });
    else this.scene.refresh();
    this.close();
  }

  private close(): void {
    this.closed = true;
    this.lost = false;
    clearTimeout(this.awayTimer);
    this.table.leave();
  }
}
