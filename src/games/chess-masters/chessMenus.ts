/**
 * Chess Masters — the boxes before a game, in order: pick a mode, pick who plays, then for
 * Upgrades the Workshop or the two-player pick and a list of the upgrades in play, where a
 * game against the computer can change either side's. It ends by handing the scene a finished
 * GameSetup. No Phaser here, so the whole flow is tested.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessMenus.test.ts
 */
import { t } from '../../i18n';
import type { GamePanelSpec } from '../../presentation/ui/gamePanel';
import { BLACK, PAWN, WHITE, emptyStock, otherColor, type Color, type PieceType, type Stock } from './chessCore';
import { TIME_CONTROLS, type TimeControlId } from './chessClock';
import type { Mode } from './chessMatch';
import { draftTitle, lineupPanel, modesPanel, readyPanel, setupPanel, shopPanel, type ShopTab } from './chessPanels';
import { buyPower, buyUpgrade, refundUpgrades, upgradesInUse, type Progress } from './chessStore';
import { powerName, upgradeName, upgradeNames, upgradeSides } from './chessText';
import {
  DRAFT_BUDGET,
  UPGRADE_IDS,
  computerUpgrades,
  costOf,
  pickPower,
  pickUpgrade,
  stockCost,
  type Level,
  type UpgradeId,
} from './chessUpgrades';

export interface GameSetup {
  mode: Mode;
  vsComputer: boolean;
  level: Level;
  /** The player's colour against the computer or a friend in another browser. */
  human: Color;
  /** Upgrades for [white, black]. */
  upgrades: [UpgradeId[], UpgradeId[]];
  /** Upgrades games: the power-ups [white, black] bring. Against the computer only the player has any. */
  powers?: [Stock, Stock];
  /** The player chose the computer's upgrades for this game, so it pays as Easy does. */
  handPicked?: boolean;
  /** Two players, each in their own browser: the other one, and what both games share. */
  friend?: { name: string; seed: number; blitz: TimeControlId };
}

export const freshSetup = (): GameSetup => ({
  mode: 'classic',
  vsComputer: true,
  level: 'easy',
  human: WHITE,
  upgrades: [[], []],
});

/**
 * Both sides of a game against the computer: the player's upgrades, then either the set the
 * player picked for the computer or, with none picked, one the computer chooses to match.
 */
export function dealUpgrades(
  setup: GameSetup,
  mine: readonly UpgradeId[],
  seed: number,
  picked: readonly UpgradeId[] | null = null,
): GameSetup {
  const own = [...mine];
  const theirs = picked ? [...picked] : computerUpgrades(setup.level, costOf(own), seed);
  return { ...setup, handPicked: picked !== null, upgrades: setup.human === WHITE ? [own, theirs] : [theirs, own] };
}

/** The set with one upgrade switched the other way, in the usual order. */
const toggled = (picks: readonly UpgradeId[], id: UpgradeId): UpgradeId[] =>
  UPGRADE_IDS.filter((u) => picks.includes(u) !== (u === id));

/** One player's picks before a two-player game. */
export interface Picks {
  ids: readonly UpgradeId[];
  powers: Stock;
}

const NO_PICKS: Picks = { ids: [], powers: emptyStock() };

const stockMessage = (result: 'bought' | 'short', name: string, n: number): string =>
  t(result === 'bought' ? 'chess.shop.stocked' : 'chess.shop.short', { name, n });

export interface MenuHost {
  progress(): Progress;
  /** Save a change to the player's progress. */
  remember(change: Partial<Progress>): void;
  open(spec: GamePanelSpec): void;
  /** Leave the menus and play. */
  start(setup: GameSetup): void;
  sound(kind: 'ui' | 'ability'): void;
  seed(): number;
}

export class ChessMenus {
  private setup: GameSetup = freshSetup();
  /** Breaks ties between the computer's equally good sets. Kept so its set holds still while yours changes. */
  private dealSeed = 0;
  /** Set while this player picks for a game against a friend, who picks in another browser. */
  private onPicked: ((picks: Picks) => void) | null = null;
  private readonly host: MenuHost;

  constructor(host: MenuHost) {
    this.host = host;
  }

  modes(): void {
    this.host.open(
      modesPanel(this.host.progress(), (mode) => {
        this.host.sound('ui');
        this.opponents(mode);
      }),
    );
  }

  opponents(mode: Mode): void {
    this.setup = { ...this.setup, mode };
    const { host } = this;
    host.open(
      setupPanel(mode, host.progress(), {
        onLevel: (level) => this.againstComputer(level),
        onTwoPlayers: () => this.twoPlayers(),
        onPlayAs: () => {
          host.remember({ playAs: host.progress().playAs === 'white' ? 'black' : 'white' });
          this.opponents(mode);
        },
        onClock: () => {
          const next = TIME_CONTROLS[(TIME_CONTROLS.indexOf(host.progress().blitz) + 1) % TIME_CONTROLS.length]!;
          host.remember({ blitz: next });
          this.opponents(mode);
        },
        onWorkshop: () => this.workshop(PAWN, ''),
        onBack: () => this.modes(),
      }),
    );
  }

  /** Spend saved points. Only games against the computer use what is bought here. */
  workshop(tab: ShopTab, message: string): void {
    const { host } = this;
    const { owned, points, powers } = host.progress();
    const note = t(typeof tab === 'string' ? 'chess.shop.powersNote' : 'chess.shop.earn');
    host.open(
      shopPanel(
        { title: t('chess.shop.title'), picks: owned, powers, points, tab, message, note },
        {
          onTab: (next) => this.workshop(next, ''),
          onBuy: (id) => {
            const { progress, result } = buyUpgrade(host.progress(), id);
            if (result === 'bought') {
              host.remember(progress);
              host.sound('ability');
            }
            this.workshop(tab, t(`chess.shop.${result}`, { name: upgradeName(id) }));
          },
          onBuyPower: (kind) => {
            const { progress, result } = buyPower(host.progress(), kind);
            if (result === 'bought') {
              host.remember(progress);
              host.sound('ability');
            }
            this.workshop(tab, stockMessage(result, powerName(kind), progress.powers[kind]));
          },
          clear: {
            label: t('chess.shop.refund'),
            onClick: () => {
              host.remember(refundUpgrades(host.progress()));
              this.workshop(tab, t('chess.shop.refunded'));
            },
          },
          done: { label: t('chess.shop.done'), onClick: () => this.opponents('upgrades') },
        },
      ),
    );
  }

  /** "Play again" with the same settings. Points may have been spent since, so both sides are dealt afresh. */
  again(previous: GameSetup): void {
    this.setup = previous;
    if (previous.mode === 'upgrades' && previous.vsComputer) {
      this.dealSeed = this.host.seed();
      this.deal();
      this.ready();
    } else {
      this.host.start(previous);
    }
  }

  private againstComputer(level: Level): void {
    this.host.remember({ level });
    const human: Color = this.host.progress().playAs === 'white' ? WHITE : BLACK;
    this.setup = { ...this.setup, vsComputer: true, level, human, upgrades: [[], []], powers: undefined, handPicked: undefined };
    if (this.setup.mode !== 'upgrades') {
      this.host.start(this.setup);
      return;
    }
    this.dealSeed = this.host.seed();
    this.deal();
    this.ready();
  }

  /** Both sides' upgrades and the player's power-ups, from what is saved now. */
  private deal(): void {
    const progress = this.host.progress();
    this.setup = {
      ...dealUpgrades(this.setup, upgradesInUse(progress), this.dealSeed, progress.foePicks),
      powers: this.setup.human === WHITE ? [progress.powers, emptyStock()] : [emptyStock(), progress.powers],
    };
  }

  /** Against the computer: switch your bought upgrades on or off. */
  private myUpgrades(piece: PieceType): void {
    const { host } = this;
    const { owned } = host.progress();
    const inUse = upgradesInUse(host.progress());
    const use = (next: readonly UpgradeId[]): void => {
      host.remember({ benched: owned.filter((id) => !next.includes(id)) });
      this.deal();
      this.myUpgrades(piece);
    };
    host.open(
      lineupPanel(
        { title: t('chess.ready.mine'), picks: inUse, available: owned, piece, note: t('chess.lineup.mineNote') },
        {
          onPiece: (next) => this.myUpgrades(next),
          onToggle: (id) => {
            host.sound('ui');
            use(toggled(inUse, id));
          },
          others: [
            { label: t('chess.lineup.allOn'), onClick: () => use(owned) },
            { label: t('chess.lineup.allOff'), onClick: () => use([]) },
          ],
          onDone: () => this.ready(),
        },
      ),
    );
  }

  /** Against the computer: pick any upgrades for it. Until something changes, it chooses its own. */
  private computerLineup(piece: PieceType): void {
    const { host } = this;
    const theirs = this.setup.upgrades[otherColor(this.setup.human)];
    const pick = (foePicks: UpgradeId[] | null): void => {
      host.remember({ foePicks });
      this.deal();
      this.computerLineup(piece);
    };
    const note = t(this.setup.handPicked ? 'chess.lineup.theirsPicked' : 'chess.lineup.theirsAuto');
    host.open(
      lineupPanel(
        { title: t('chess.ready.theirs'), picks: theirs, available: UPGRADE_IDS, piece, note },
        {
          onPiece: (next) => this.computerLineup(next),
          onToggle: (id) => {
            host.sound('ui');
            pick(toggled(theirs, id));
          },
          others: [
            { label: t('chess.lineup.none'), onClick: () => pick([]) },
            { label: t('chess.lineup.auto'), onClick: () => pick(null) },
          ],
          onDone: () => this.ready(),
        },
      ),
    );
  }

  /** Against a friend in another browser: only this player's side. */
  friendPicks(color: Color, onPicked: (picks: Picks) => void): void {
    this.onPicked = onPicked;
    this.draft(color, PAWN, NO_PICKS, '');
  }

  private twoPlayers(): void {
    this.onPicked = null;
    this.setup = { ...this.setup, vsComputer: false, upgrades: [[], []], powers: undefined, handPicked: undefined };
    if (this.setup.mode === 'upgrades') this.draft(WHITE, PAWN, NO_PICKS, '');
    else this.host.start(this.setup);
  }

  /** Two players pick in turn from equal budgets. Tapping an upgrade again gives it back. */
  private draft(color: Color, tab: ShopTab, picked: Picks, message: string): void {
    const { ids, powers } = picked;
    const points = DRAFT_BUDGET - costOf(ids) - stockCost(powers);
    this.host.open(
      shopPanel(
        { title: draftTitle(color), picks: ids, powers, points, tab, message, note: t('chess.draft.note', { n: DRAFT_BUDGET }) },
        {
          onTab: (next) => this.draft(color, next, picked, ''),
          onBuy: (id) => {
            if (ids.includes(id)) {
              this.draft(color, tab, { ids: ids.filter((u) => u !== id), powers }, '');
              return;
            }
            const bought = pickUpgrade(ids, points, id);
            if (bought.result === 'bought') this.host.sound('ability');
            this.draft(color, tab, { ids: bought.picks, powers }, t(`chess.shop.${bought.result}`, { name: upgradeName(id) }));
          },
          onBuyPower: (kind) => {
            const bought = pickPower(powers, points, kind);
            if (bought.result === 'bought') this.host.sound('ability');
            this.draft(color, tab, { ids, powers: bought.stock }, stockMessage(bought.result, powerName(kind), bought.stock[kind]));
          },
          clear: { label: t('chess.draft.clear'), onClick: () => this.draft(color, tab, NO_PICKS, '') },
          done: {
            label: t(this.onPicked ? 'chess.ready.start' : color === WHITE ? 'chess.draft.next' : 'chess.draft.start'),
            onClick: () => {
              if (this.onPicked) return this.onPicked(picked);
              const upgrades: GameSetup['upgrades'] = [this.setup.upgrades[0], this.setup.upgrades[1]];
              upgrades[color] = [...ids];
              const [white, black] = this.setup.powers ?? [emptyStock(), emptyStock()];
              this.setup = { ...this.setup, upgrades, powers: color === WHITE ? [powers, black] : [white, powers] };
              if (color === WHITE) this.draft(BLACK, PAWN, NO_PICKS, '');
              else this.ready();
            },
          },
        },
      ),
    );
  }

  /** Before an Upgrades game, both sides' new moves are laid out. Against the computer, either can be changed. */
  private ready(): void {
    const sides = upgradeSides(this.setup).map(({ who, ids, powers }) => ({ who, list: upgradeNames(ids, powers) }));
    const { vsComputer, handPicked } = this.setup;
    this.host.open(
      readyPanel(
        { sides, handPicked },
        {
          onStart: () => this.host.start(this.setup),
          onBack: () => (vsComputer ? this.opponents('upgrades') : this.draft(WHITE, PAWN, NO_PICKS, '')),
          choose: vsComputer ? { onMine: () => this.myUpgrades(PAWN), onTheirs: () => this.computerLineup(PAWN) } : undefined,
        },
      ),
    );
  }
}
