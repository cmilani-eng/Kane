/**
 * Chess Masters — the Phaser scene. The rules live in chessRules.ts and chessMatch.ts (pure,
 * tested), the computer in chessAi.ts (run in a Web Worker), taps in chessSelection.ts, the
 * boxes before a game in chessMenus.ts, the wording in chessText.ts, the drawing in
 * chessArt.ts and chessHud.ts, saved progress in chessStore.ts, and a game against a friend in
 * another browser in chessFriend.ts and friendTable.ts. This file wires them together: turns, the
 * clock, the screen and the end of a game.
 *
 * Called by: src/games/chess-masters/index.ts (registry), src/main.ts
 */
import Phaser from 'phaser';
import { isReduceMotion } from '../../database/motionPrefs';
import { t } from '../../i18n';
import { playSfx } from '../../presentation/audio/sfx';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { clearSearchParam } from '../../presentation/scenes/pickerUrl';
import { placeInviteKey } from '../../presentation/ui/inviteKey';
import { STRENGTH, type AiSettings } from './chessAi';
import { AiClient } from './chessAiClient';
import { NO_BANTER_YET, endMoment, startMoment, turnMoment, type BanterMoment } from './chessBanter';
import { ChatInputBar, pointInBox, toGamePoint } from '../../presentation/ui/chatInputBar';
import { RECENT_LINES, askChessBot, currentTesterNote, llmBotAvailable, type BotAnswer } from './chessBotLlm';
import { appendChat, botReply, detectTone, privacyReply, type ChatLine } from './chessChat';
import { drawBoard } from './chessArt';
import { createClock, flaggedColor, formatClock, pressClock, stopClock, tickClock, type Clock } from './chessClock';
import {
  BLACK,
  ORB_POWERS,
  PAWN,
  POWER_KINDS,
  SHOP_POWERS,
  WHITE,
  otherColor,
  type Action,
  type Color,
  type PowerKind,
} from './chessCore';
import { FriendTable, type TableHost } from './chessFriend';
import { ChessHud, ensureIconTextures, type CardView, type ClockView, type HudView, type TrayView } from './chessHud';
import { boardFacts, type BoardNote } from './chessInsight';
import { chessLayout, squareFromPoint, type ChessLayout } from './chessLayout';
import { createMatch, flagFall, playAction, resign, type Match, type Outcome, type TurnReport } from './chessMatch';
import { ChessMenus, freshSetup, type GameSetup } from './chessMenus';
import { sitDown, tableIsOpen } from '../../networking/friendTable';
import { chatHistoryPanel, helpPages, helpPanel, overPanel, pausePanel, promotePanel } from './chessPanels';
import { MAX_HELD, isInCheck, legalActions } from './chessRules';
import { noChoice, pressBoard, releaseBoard, tapPower, type Choice, type Press } from './chessSelection';
import { claimPoints, emptyProgress, finishGame, loadProgress, saveProgress, type Progress } from './chessStore';
import {
  describeSquare,
  endReason,
  endTitle,
  eventText,
  infoText,
  modeName,
  mySide,
  playerName,
  powerName,
  statusLines,
  upgradeSides,
} from './chessText';
import { maskOf } from './chessUpgrades';
import { reportPlay } from '../../scoreboard/scoreboard';

const BOARD_KEY = 'chess-masters-board';
const COVER_KEY = 'chess-masters-cover';
const PAGE_COLOR = 0x0b1225;
const SLIDE_MS = 190;
/** The computer never answers faster than this, so its move can be followed. */
const REPLY_DELAY_MS = 550;
const BLITZ_REPLY_DELAY_MS = 220;
/** A friend's clock that has run out here may not have there: their last move gets this long to arrive. */
const FRIEND_FLAG_MS = 5000;

/** `menu` covers every box shown before a game; the rest belong to a game on the board. */
type Screen = 'menu' | 'playing' | 'promote' | 'pause' | 'help' | 'over' | 'review';

const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31);
const dprOf = (): number => Math.min(window.devicePixelRatio || 1, 2);
/** How long the computer "thinks" before a chat reply lands. */
const CHAT_REPLY_MS = 420;
const CHAT_DRAFT_MAX = 80;

export class ChessMastersScene extends Phaser.Scene {
  private screen: Screen = 'menu';
  private progress: Progress = emptyProgress();
  private setup: GameSetup = freshSetup();
  private match: Match | null = null;
  private clock: Clock | null = null;
  private lastTick = 0;

  private choice: Choice = noChoice();
  private press: Press | null = null;
  /** What the last action did. */
  private event = '';
  private flipped = false;
  private thinking = false;
  private slide: { from: number; to: number; started: number } | null = null;
  /** Goes up with every new game, so a late answer for an old one is ignored. */
  private gameNumber = 0;
  private earned: { earned: number; total: number; claim: number } | undefined;
  private recorded = false;

  /** Chat with the computer (vs AI only). */
  private chatLog: ChatLine[] = [];
  private chatDraft = '';
  /** The typing bar for touch screens, and whether the current finger went down on the chat box. */
  private chatInput: ChatInputBar | null = null;
  private touchStartedInChatField = false;
  private chatWaiting = false;
  private chatTimer: number | null = null;
  /** The turn count when the talking bot last spoke up on its own, and whether it is mid-request. */
  private lastBanterTurn = NO_BANTER_YET;
  private banterBusy = false;
  /** Odd things on the board the bot has already joked about this game, so it does not repeat them. */
  private toldNotes = new Set<BoardNote>();

  /** The friend being played, in their own browser. */
  private table: FriendTable | null = null;
  /** When the friend's clock was first seen at zero. */
  private friendFlaggedAt: number | null = null;

  private host: TableHost | null = null;
  private menus: ChessMenus | null = null;
  private panel: GamePanel | null = null;
  private hud: ChessHud | null = null;
  private ai: AiClient | null = null;
  private replyTimer: number | null = null;
  private board: ChessLayout | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private boardTexture: Phaser.Textures.CanvasTexture | null = null;
  private boardImage: Phaser.GameObjects.Image | null = null;
  private cover: Phaser.GameObjects.Image | null = null;

  constructor() {
    super('ChessMasters');
  }

  preload(): void {
    // The cover is a nicety: if it fails to load, the menus show the plain page colour.
    if (!this.textures.exists(COVER_KEY)) {
      this.load.svg(COVER_KEY, `${import.meta.env.BASE_URL}covers/chess-masters.svg`, { width: 1290, height: 774 });
    }
  }

  create(): void {
    // Phaser reuses this object each time the scene starts, so everything is reset here.
    this.screen = 'menu';
    this.setup = freshSetup();
    this.match = null;
    this.clock = null;
    this.resetBoardState();
    this.gameNumber++;
    this.progress = loadProgress();

    this.cameras.main.setBackgroundColor(PAGE_COLOR);
    if (this.textures.exists(COVER_KEY)) this.cover = this.add.image(0, 0, COVER_KEY).setDepth(0).setAlpha(0.5);
    ensureIconTextures(this);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 8;
    this.canvas.height = 8;
    this.remakeBoardTexture();
    this.boardImage = this.add.image(0, 0, BOARD_KEY).setDepth(1).setVisible(false);
    this.hud = new ChessHud(this);
    this.ai = new AiClient();
    this.table = null;
    this.host = {
      progress: () => this.progress,
      remember: (change) => this.remember(change),
      open: (spec) => this.openPanel(spec),
      start: (setup) => this.beginGame(setup),
      sound: (kind) => playSfx(kind),
      seed: randomSeed,
      play: (action, ms) => this.friendPlays(action, ms),
      end: (outcome) => this.endGame(outcome),
      clear: () => this.leaveGame(),
      refresh: () => (this.screen === 'over' ? this.showOver() : this.render()),
      leaveTable: () => this.showModes(),
    };
    this.menus = new ChessMenus(this.host);
    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));
    this.chatInput = new ChatInputBar(
      {
        onType: (value) => {
          this.chatDraft = value.slice(0, CHAT_DRAFT_MAX);
          this.render();
        },
        onSend: (value) => {
          this.chatDraft = value.slice(0, CHAT_DRAFT_MAX);
          this.sendChat(this.chatDraft);
          this.chatInput?.close();
        },
      },
      CHAT_DRAFT_MAX,
    );
    // Phones only show their keyboard if the input is focused inside the tap itself, and Phaser
    // delivers pointer events a frame later, so the chat box listens to the raw touches too.
    this.game.canvas.addEventListener('touchstart', this.onCanvasTouchStart, { passive: true });
    this.game.canvas.addEventListener('touchend', this.onCanvasTouchEnd, { passive: true });

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.keyboard?.on('keydown-ESC', this.onEscape, this);
    this.input.keyboard?.on('keydown', this.onChatKey, this);
    this.scale.on('resize', this.layout, this);
    this.game.events.on(Phaser.Core.Events.RESUME, this.onResumed, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.layout();
    // Invited (`?join=<code>`), or the host: the picker's invite sheet has opened the lobby already.
    const code = new URLSearchParams(window.location.search).get('join');
    if (code) clearSearchParam('join');
    if (code || tableIsOpen()) this.openTable(code);
    else this.showModes();
  }

  private resetBoardState(): void {
    this.choice = noChoice();
    this.press = null;
    this.event = '';
    this.flipped = false;
    this.thinking = false;
    this.slide = null;
    this.earned = undefined;
    this.recorded = false;
    this.friendFlaggedAt = null;
    this.clearChat();
  }

  private clearChat(): void {
    this.chatInput?.close();
    if (this.chatTimer !== null) window.clearTimeout(this.chatTimer);
    this.chatTimer = null;
    this.chatLog = [];
    this.chatDraft = '';
    this.chatWaiting = false;
    this.lastBanterTurn = NO_BANTER_YET;
    this.banterBusy = false;
    this.toldNotes = new Set();
  }

  private remember(change: Partial<Progress>): void {
    this.progress = { ...this.progress, ...change };
    saveProgress(this.progress);
  }

  private showModes(): void {
    this.table?.leave();
    this.table = null;
    this.leaveGame();
    this.menus?.modes();
  }

  /** Play a friend: join the lobby they opened under `code`, or with null wait in this player's own. */
  private openTable(code: string | null): void {
    this.leaveGame();
    this.table = new FriendTable(code, this.host!, this.menus!, sitDown);
    this.layout(); // nobody else can be invited now
  }

  // ---------------------------------------------------------------- game flow

  private beginGame(setup: GameSetup): void {
    this.stopComputer();
    this.closePanel();
    this.gameNumber++;
    this.resetBoardState();
    this.setup = setup;
    const [white, black] = setup.upgrades;
    this.match = createMatch({
      mode: setup.mode,
      upgrades: [maskOf(white), maskOf(black)],
      powers: setup.powers,
      seed: setup.friend?.seed ?? randomSeed(),
    });
    this.clock = setup.mode === 'blitz' ? createClock(setup.friend?.blitz ?? this.progress.blitz) : null;
    this.lastTick = performance.now();
    this.flipped = mySide(setup) === BLACK;
    this.screen = 'playing';
    if (!this.table || this.table.host) reportPlay('chess-masters'); // one game, though two browsers play it
    this.layout();
    this.continueTurn();
    this.banter(startMoment(), 0);
  }

  private leaveGame(): void {
    this.stopComputer();
    this.gameNumber++;
    this.screen = 'menu';
    this.match = null;
    this.clock = null;
    this.resetBoardState();
    this.layout();
  }

  private playAgain(): void {
    this.leaveGame();
    this.menus?.again(this.setup);
  }

  private humanTurn(): boolean {
    const match = this.match;
    const side = mySide(this.setup);
    return !!match && !match.outcome && (side === null || match.pos.turn === side);
  }

  private canAct(): boolean {
    return this.screen === 'playing' && !this.thinking && !this.slide && this.humanTurn();
  }

  private continueTurn(): void {
    if (this.screen !== 'playing' || !this.match || this.slide) return;
    if (this.match.outcome) this.finish();
    else if (this.setup.vsComputer && !this.humanTurn()) this.askComputer();
    else this.render();
  }

  private askComputer(): void {
    const { match, ai } = this;
    if (!match || !ai || this.thinking) return;
    this.thinking = true;
    this.render();
    const game = this.gameNumber;
    const asked = performance.now();
    const settings: AiSettings = { level: this.setup.level, seed: randomSeed() };
    if (this.clock) {
      // Spend the clock sensibly: a slice of what is left, plus most of the increment.
      const slice = this.clock.remaining[match.pos.turn] / 30 + this.clock.increment * 0.6;
      settings.timeMs = Math.max(80, Math.min(STRENGTH[this.setup.level].timeMs, slice));
    }
    // The clock builds a new match when it runs out, which makes this question stale.
    const current = (): boolean => game === this.gameNumber && this.thinking && this.match === match;
    void ai.think({ pos: match.pos, seen: match.seen, powerUps: match.mode === 'powerup' }, settings).then((reply) => {
      if (!current()) return;
      const delay = this.clock ? BLITZ_REPLY_DELAY_MS : REPLY_DELAY_MS;
      this.replyTimer = window.setTimeout(() => {
        this.replyTimer = null;
        if (!current()) return;
        this.thinking = false;
        if (reply && this.perform(reply.action)) return;
        // Never expected, but the game must not stall: any legal action will do.
        const fallback = legalActions(match.pos)[0];
        if (fallback) this.perform(fallback);
      }, Math.max(0, delay - (performance.now() - asked)));
    });
  }

  private stopComputer(): void {
    this.ai?.cancel();
    if (this.replyTimer !== null) window.clearTimeout(this.replyTimer);
    this.replyTimer = null;
    this.thinking = false;
  }

  /** What a friend did in their browser. False if the rules do not allow it. */
  private friendPlays(action: Action, ms?: number): boolean {
    this.runClock();
    const match = this.match;
    if (!match || match.outcome) return true; // it ended here before this arrived
    const friend = match.pos.turn;
    if (friend === this.setup.human || !this.perform(action)) return false;
    // Their own clock is the one that counts: this one also ran while the move was on its way.
    if (this.clock && ms !== undefined) this.clock.remaining[friend] = ms;
    this.friendFlaggedAt = null;
    // A finished game does not wait for the menu or the help to be closed.
    if (this.match?.outcome && this.screen !== 'over') {
      this.closePanel();
      this.screen = 'playing';
      this.continueTurn();
    }
    return true;
  }

  /** Play one action (a player's, a friend's or the computer's). False if it could not be played. */
  private perform(action: Action): boolean {
    this.runClock();
    const before = this.match;
    if (!before || before.outcome) return false;
    const mover = before.pos.turn;
    const result = playAction(before, action);
    if (!result) return false;
    this.match = result.match;
    if (this.clock && result.report.turnEnded) this.clock = pressClock(this.clock, mover);
    if (this.setup.friend && mover === this.setup.human) this.table?.tell({ action, ms: this.clock?.remaining[mover] });

    this.choice = noChoice();
    this.event = eventText(action, result.report, this.setup, mover);
    // The end of a game gets its own remark in finish(), so only mid-game moments are handled here.
    if (!result.match.outcome && this.setup.vsComputer && llmBotAvailable()) {
      const moment = turnMoment({
        report: result.report,
        mover,
        human: this.setup.human,
        turns: result.match.turns,
        lastBanterTurn: this.lastBanterTurn,
        board: boardFacts(result.match, this.setup.human),
        told: this.toldNotes,
      });
      this.banter(moment, result.match.turns);
    }
    this.playSounds(action, result.report);
    if ((action.type === 'move' || action.type === 'teleport') && !isReduceMotion()) {
      this.slide = { from: action.from, to: action.to, started: performance.now() };
    }
    this.render();
    this.continueTurn();
    return true;
  }

  private playSounds(action: Action, report: TurnReport): void {
    if (report.captured) playSfx('attack');
    else if (action.type !== 'move') playSfx('ability');
    else playSfx('select');
    if (report.collected) playSfx('gather');
    if (report.check) playSfx('alert');
  }

  /** Ends the game some other way than on the board. False if there is none to end. */
  private endGame(outcome: Outcome): boolean {
    if (!this.match || this.match.outcome) return false;
    this.match = { ...this.match, outcome };
    this.slide = null;
    this.closePanel();
    this.screen = 'playing';
    this.finish();
    return true;
  }

  private finish(): void {
    const match = this.match;
    if (!match?.outcome) return;
    this.stopComputer();
    if (this.clock) this.clock = stopClock(this.clock);
    this.choice = noChoice();
    this.screen = 'over';
    const { winner } = match.outcome;
    const human = this.setup.vsComputer ? this.setup.human : null;
    if (!this.recorded && human !== null) {
      const result = winner === null ? 'draw' : winner === human ? 'win' : 'loss';
      const done = finishGame(this.progress, {
        level: this.setup.level,
        result,
        captured: match.captured[human],
        handPicked: this.setup.handPicked,
        checkmate: match.outcome.reason === 'checkmate',
      });
      this.remember(done.progress);
      this.banter(endMoment(match.outcome, human), match.turns, true);
      this.earned = { earned: done.earned, total: done.progress.points, claim: done.claim };
    }
    this.recorded = true;
    const side = mySide(this.setup);
    playSfx(winner !== null && (side === null || winner === side) ? 'victory' : 'defeat');
    this.render();
    this.showOver();
  }

  private showOver(): void {
    const outcome = this.match?.outcome;
    if (!outcome) return;
    const seeBoard = (): void => {
      this.screen = 'review';
      this.closePanel();
      this.render();
    };
    if (this.setup.friend) return this.table?.showOver(outcome, seeBoard);
    const human = this.setup.vsComputer ? this.setup.human : null;
    this.openPanel(
      overPanel(
        {
          title: endTitle(outcome, human),
          reason: endReason(outcome, human),
          points: this.earned,
          workshop: human !== null,
        },
        {
          onClaim: () => this.claim(),
          onAgain: () => this.playAgain(),
          onBoard: seeBoard,
          onWorkshop: () => {
            this.leaveGame();
            this.menus?.workshop(PAWN, '');
          },
          onModes: () => this.showModes(),
        },
      ),
    );
  }

  /** Take the points a checkmate offers, once. */
  private claim(): void {
    if (!this.earned?.claim) return;
    const { earned, claim } = this.earned;
    this.remember(claimPoints(this.progress, claim));
    this.earned = { earned: earned + claim, total: this.progress.points, claim: 0 };
    playSfx('gather');
    this.showOver();
  }

  // ---------------------------------------------------------------- pause, help, promotion

  /** Stop the clock and the computer to open a box over the game; false if there is no game to cover. */
  private interrupt(screen: 'pause' | 'help'): boolean {
    if (this.screen !== 'playing' && this.screen !== 'review') return false;
    this.runClock();
    // The clock may have just run out, which ends the game and opens its own box.
    if (this.panel) return false;
    this.stopComputer();
    this.screen = screen;
    return true;
  }

  private resume(): void {
    this.closePanel();
    this.screen = this.match?.outcome ? 'review' : 'playing';
    this.lastTick = performance.now();
    this.render();
    this.continueTurn();
  }

  private lastBotLine(): string | null {
    if (this.chatWaiting) return t('chess.chat.thinking');
    for (let i = this.chatLog.length - 1; i >= 0; i--) {
      if (this.chatLog[i]?.speaker === 'bot') return this.chatLog[i]!.text;
    }
    return null;
  }

  private sendChat(raw: string): void {
    const text = raw.trim().slice(0, CHAT_DRAFT_MAX);
    if (!text || this.chatWaiting || !this.setup.vsComputer) return;
    if (this.screen !== 'playing' && this.screen !== 'review') return;
    this.chatDraft = '';
    this.chatLog = appendChat(this.chatLog, { speaker: 'you', text });
    this.chatWaiting = true;
    playSfx('ui');
    this.render();
    const game = this.gameNumber;
    const tone = detectTone(text);
    const level = this.setup.level;
    if (this.chatTimer !== null) window.clearTimeout(this.chatTimer);
    const startedAt = performance.now();
    // The persona answers when it can; otherwise (switched off, not signed in, offline, over the
    // daily cap, or a reply that failed its checks) the canned line for this level and tone is used.
    const answer: Promise<BotAnswer | null> = llmBotAvailable()
      ? askChessBot(level, { event: 'chat', text, board: this.currentBoard() }, this.recentBotLines())
      : Promise.resolve(null);
    void answer.then((result) => {
      if (game !== this.gameNumber) return;
      const wait = Math.max(0, CHAT_REPLY_MS - (performance.now() - startedAt));
      this.chatTimer = window.setTimeout(() => {
        this.chatTimer = null;
        if (game !== this.gameNumber) return;
        // Testers (`?chessbot=on`) see a short tag on a canned line saying why the persona did not answer.
        const why = result ? null : currentTesterNote();
        const reply =
          result?.kind === 'line'
            ? result.line
            : result?.kind === 'privacy'
              ? privacyReply(randomSeed())
              : `${botReply(level, tone, randomSeed())}${why ? ` [canned: ${why}]` : ''}`;
        this.chatLog = appendChat(this.chatLog, { speaker: 'bot', text: reply });
        this.chatWaiting = false;
        playSfx('select');
        if (this.match) this.render();
      }, wait);
    });
  }

  /** What is on the board right now, for the bot to joke about (undefined before a game starts). */
  private currentBoard(): ReturnType<typeof boardFacts> | undefined {
    return this.match ? boardFacts(this.match, this.setup.human) : undefined;
  }

  /** The bot's latest lines, so the persona can avoid repeating itself. */
  private recentBotLines(): string[] {
    return this.chatLog
      .filter((line) => line.speaker === 'bot')
      .slice(-RECENT_LINES)
      .map((line) => line.text);
  }

  /**
   * Let the talking bot comment on a moment the rules found. Quiet when the bot is off, when it
   * is already talking (unless `force`, used at the end of a game), or if the request fails.
   */
  private banter(moment: BanterMoment | null, turn: number, force = false): void {
    if (!moment || !this.setup.vsComputer || !llmBotAvailable()) return;
    if (!force && (this.banterBusy || this.chatWaiting)) return;
    this.banterBusy = true;
    this.lastBanterTurn = turn;
    // A joke about something odd on the board is only made once per game.
    if (moment.event === 'player-moved') for (const note of moment.board?.notes ?? []) this.toldNotes.add(note);
    const game = this.gameNumber;
    void askChessBot(this.setup.level, moment, this.recentBotLines()).then((answer) => {
      if (game !== this.gameNumber) return;
      this.banterBusy = false;
      if (answer?.kind !== 'line') return;
      this.chatLog = appendChat(this.chatLog, { speaker: 'bot', text: answer.line });
      if (this.match) this.render();
    });
  }

  /** Tapping the chat box opens the typing bar (and with it the on-screen keyboard on a touch screen). */
  private openChatInput(): void {
    if (!this.setup.vsComputer || this.panel || this.chatWaiting) return;
    if (this.screen !== 'playing' && this.screen !== 'review') return;
    this.chatInput?.open(this.chatDraft, { placeholder: t('chess.chat.hint'), sendLabel: t('chess.chat.send') });
  }

  private chatFieldAt(touch: Touch | undefined): boolean {
    const box = this.hud?.chatField;
    if (!touch || !box) return false;
    const point = toGamePoint(touch.clientX, touch.clientY, this.game.canvas.getBoundingClientRect(), {
      width: this.scale.width,
      height: this.scale.height,
    });
    return !!point && pointInBox(point.x, point.y, box);
  }

  private readonly onCanvasTouchStart = (event: TouchEvent): void => {
    this.touchStartedInChatField = this.chatFieldAt(event.changedTouches[0]);
  };

  private readonly onCanvasTouchEnd = (event: TouchEvent): void => {
    const started = this.touchStartedInChatField;
    this.touchStartedInChatField = false;
    if (started && this.chatFieldAt(event.changedTouches[0])) this.openChatInput();
  };

  private readonly onChatKey = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement) return;
    if (!this.setup.vsComputer || this.panel || this.chatWaiting) return;
    if (this.screen !== 'playing' && this.screen !== 'review') return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.sendChat(this.chatDraft);
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      if (!this.chatDraft) return;
      this.chatDraft = this.chatDraft.slice(0, -1);
      this.render();
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.chatDraft.length >= CHAT_DRAFT_MAX) return;
    event.preventDefault();
    this.chatDraft += event.key;
    this.render();
  };

  private pause(): void {
    if (!this.interrupt('pause')) return;
    // Points not claimed before looking at the board are still on offer.
    if (this.earned?.claim) return this.showOver();
    const over = !!this.match?.outcome;
    if (this.setup.friend) {
      if (!over) return this.table?.showMenu(() => this.resume(), () => this.giveUp());
      this.screen = 'over'; // the friend may leave or start again while the box is open
      this.showOver();
      return;
    }
    this.openPanel(
      pausePanel(over, {
        onResume: () => this.resume(),
        onNewGame: () => this.playAgain(),
        onResign: over ? undefined : () => this.giveUp(),
        onModes: () => this.showModes(),
      }),
    );
  }

  /** You resign your own game; with two players on this screen the side to move does. */
  private giveUp(): void {
    if (this.match) this.endHere(resign(this.match, mySide(this.setup) ?? this.match.pos.turn));
  }

  /** An end the friend's browser cannot work out from the moves. */
  private endHere({ outcome }: Match): void {
    if (outcome && this.endGame(outcome) && this.setup.friend) this.table?.tell({ over: outcome });
  }

  private openHelp(): void {
    if (!this.interrupt('help')) return;
    const pages = helpPages(this.setup.mode, upgradeSides(this.setup));
    const show = (page: number): void => {
      this.openPanel(helpPanel(pages, page, () => show((page + 1) % pages.length), () => this.resume()));
    };
    show(0);
  }

  /** The last five interactions with the computer, in a box that pauses the game while it is open. */
  private openChatHistory(): void {
    if (!this.setup.vsComputer || !this.interrupt('help')) return;
    const botName = playerName(this.setup, otherColor(this.setup.human));
    this.openPanel(chatHistoryPanel(this.chatLog, botName, () => this.resume()));
  }

  private showPromotion(from: number, to: number, double: boolean): void {
    this.screen = 'promote';
    this.openPanel(
      promotePanel(
        (promo) => {
          this.closePanel();
          this.screen = 'playing';
          this.perform({ type: 'move', from, to, promo, double });
        },
        () => this.cancelPromotion(),
      ),
    );
  }

  private cancelPromotion(): void {
    this.closePanel();
    this.screen = 'playing';
    this.choose(noChoice());
  }

  private readonly onEscape = (): void => {
    if (this.screen === 'pause' || this.screen === 'help') this.resume();
    else if (this.screen === 'promote') this.cancelPromotion();
    else if (this.screen === 'playing' && (this.choice.power || this.choice.selected >= 0)) this.choose(noChoice());
    else this.pause();
  };

  // ---------------------------------------------------------------- taps

  private choose(choice: Choice): void {
    if (choice.selected >= 0 && choice.selected !== this.choice.selected) playSfx('select');
    this.choice = choice;
    this.render();
  }

  private squareUnder(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): number {
    // A tap on a button (or on a box and the shade behind it) belongs to that, not the board.
    if (over.length > 0 || this.panel || !this.board || !this.match) return -1;
    return squareFromPoint(this.board.board, pointer.x, pointer.y, this.flipped);
  }

  private onPointerDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    const square = this.squareUnder(pointer, over);
    this.press = null;
    if (square < 0) return;
    if (!this.canAct()) {
      this.press = { square, deselects: false };
      return;
    }
    const down = pressBoard(this.match!.pos, this.choice, square);
    this.press = down.press;
    if (down.choice !== this.choice) this.choose(down.choice);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    const square = this.squareUnder(pointer, over);
    const press = this.press;
    this.press = null;
    if (square < 0 || !press) return;
    if (!this.canAct()) {
      // While waiting, a tap still explains what is on the square.
      if (describeSquare(this.match!.pos, square)) this.choose({ ...this.choice, about: { square } });
      return;
    }
    const result = releaseBoard(this.match!.pos, this.choice, press, square);
    if (result.action) this.perform(result.action);
    else if (result.promotion) this.showPromotion(result.promotion.from, result.promotion.to, result.promotion.double);
    else if (result.choice !== this.choice) this.choose(result.choice);
  }

  private onPowerButton(kind: PowerKind): void {
    if (!this.match) return;
    const next = tapPower(this.match.pos, this.choice, kind, this.canAct());
    if (next.power) playSfx('ui');
    this.choose(next);
  }

  // ---------------------------------------------------------------- time

  /** Nobody is charged for the time the invite sheet stopped the game. A hidden tab passes the time away, and is. */
  private onResumed(away: number): void {
    if (away === 0) this.lastTick = performance.now();
  }

  /** Charge the time since the last call to whoever's clock is running. */
  private runClock(): void {
    const now = performance.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (!this.clock || !this.match || this.match.outcome) return;
    // Against a friend no box stops the clock.
    if (!this.setup.friend && this.screen !== 'playing' && this.screen !== 'promote') return;
    this.clock = tickClock(this.clock, elapsed);
    const out = flaggedColor(this.clock);
    if (out !== null && this.setup.friend && out !== this.setup.human) this.friendFlaggedAt ??= now;
    if (out === null || (this.friendFlaggedAt !== null && now - this.friendFlaggedAt < FRIEND_FLAG_MS)) {
      this.hud?.setClocks(this.clockView(this.farColor()), this.clockView(otherColor(this.farColor())));
      return;
    }
    this.endHere(flagFall(this.match, out));
  }

  update(): void {
    this.runClock();
    if (!this.slide) return;
    if (performance.now() - this.slide.started >= SLIDE_MS) {
      this.slide = null;
      this.render();
      this.continueTurn();
    } else {
      this.drawBoardNow();
    }
  }

  // ---------------------------------------------------------------- drawing

  private farColor(): Color {
    return this.flipped ? WHITE : BLACK;
  }

  private clockView(color: Color): ClockView | null {
    if (!this.clock) return null;
    const ms = this.clock.remaining[color];
    return { text: formatClock(ms), low: ms < 20_000 };
  }

  private cardView(match: Match, color: Color): CardView {
    const bot =
      this.setup.vsComputer && color !== this.setup.human
        ? { level: this.setup.level, bubble: this.lastBotLine() }
        : undefined;
    return {
      name: playerName(this.setup, color),
      color,
      captured: match.captured[color],
      // Any number of Workshop power-ups can be held, so those show once each; the buttons count them.
      held: POWER_KINDS.flatMap((kind) => {
        const count = match.pos.held[color][kind];
        return Array<PowerKind>(match.mode === 'upgrades' ? Math.min(1, count) : count).fill(kind);
      }),
      clock: this.clockView(color),
      active: !match.outcome && match.pos.turn === color,
      bot,
    };
  }

  /** The power-up buttons for this game: Workshop ones that either side brought, for the whole game. */
  private trayKinds(): readonly PowerKind[] {
    return SHOP_POWERS.filter((kind) => this.setup.powers?.some((stock) => stock[kind] > 0));
  }

  private trayView(match: Match): TrayView[] {
    const side = mySide(this.setup) ?? match.pos.turn;
    // Collected ones show while held: always showing every kind would take room from the board.
    const kinds = match.mode === 'powerup' ? ORB_POWERS.filter((kind) => match.pos.held[side][kind] > 0) : this.trayKinds();
    return kinds.map((kind) => ({
      kind,
      label: powerName(kind),
      count: match.pos.held[side][kind],
      ready: this.canAct() && !match.pos.second && match.pos.held[side][kind] > 0,
      selected: this.choice.power?.kind === kind,
      onClick: () => this.onPowerButton(kind),
    }));
  }

  private hudView(match: Match): HudView {
    const far = this.farColor();
    const flip = (): void => {
      this.flipped = !this.flipped;
      this.render();
    };
    return {
      title: modeName(match.mode),
      far: this.cardView(match, far),
      near: this.cardView(match, otherColor(far)),
      ...statusLines(match, this.setup, this.choice, this.humanTurn(), this.event),
      ...(this.table?.lost && !match.outcome ? { detail: t('chess.friend.lost', { name: this.setup.friend!.name }) } : {}),
      tray: this.trayView(match),
      buttons: [
        { label: t('chess.btn.help'), onClick: () => this.openHelp() },
        ...(this.setup.vsComputer ? [{ label: t('chess.btn.chat'), onClick: () => this.openChatHistory() }] : []),
        { label: t('chess.btn.flip'), onClick: flip },
        { label: t('chess.btn.menu'), onClick: () => this.pause() },
      ],
      info: infoText(match, this.choice.about, mySide(this.setup)),
      chat: this.setup.vsComputer
        ? {
            draft: this.chatDraft,
            placeholder: t('chess.chat.hint'),
            waiting: this.chatWaiting,
            sendLabel: t('chess.chat.send'),
            onSend: () => this.sendChat(this.chatDraft),
            onOpen: () => this.openChatInput(),
          }
        : null,
    };
  }

  private render(): void {
    if (!this.match || !this.board) return;
    this.drawBoardNow();
    this.hud?.render(this.board, this.hudView(this.match));
  }

  private drawBoardNow(): void {
    const { match, board, canvas, boardTexture } = this;
    const ctx = canvas?.getContext('2d');
    if (!match || !board || !ctx) return;
    const { pos } = match;
    const last = match.log[match.log.length - 1]?.action;
    const { power, selected, targets } = this.choice;
    ctx.setTransform(dprOf(), 0, 0, dprOf(), 0, 0);
    drawBoard(ctx, board.board.w, {
      pos,
      flipped: this.flipped,
      selected: power && power.from >= 0 ? power.from : selected,
      targets,
      powerKind: power && power.kind !== 'double' ? power.kind : null,
      lastSquares: !last ? [] : 'target' in last ? [last.target] : [last.from, last.to],
      checkSquare: isInCheck(pos, pos.turn) ? pos.kings[pos.turn] : -1,
      slide: this.slide
        ? { from: this.slide.from, to: this.slide.to, progress: (performance.now() - this.slide.started) / SLIDE_MS }
        : null,
    });
    boardTexture?.refresh();
  }

  private remakeBoardTexture(): void {
    if (this.textures.exists(BOARD_KEY)) this.textures.remove(BOARD_KEY);
    this.boardTexture = this.textures.addCanvas(BOARD_KEY, this.canvas!);
    this.boardImage?.setTexture(BOARD_KEY);
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    if (width < 1 || height < 1) return;
    if (this.cover) {
      const k = Math.max(width / this.cover.width, height / this.cover.height);
      this.cover.setPosition(width / 2, height / 2).setScale(k).setVisible(!this.match);
    }
    this.boardImage?.setVisible(!!this.match);
    if (!this.match || !this.canvas) {
      this.board = null;
      this.hud?.clear();
      this.placeInvite();
      return;
    }
    const powers = this.setup.mode === 'powerup' ? MAX_HELD : this.trayKinds().length;
    this.board = chessLayout(width, height, powers, this.setup.vsComputer);
    this.placeInvite(this.board.board.y < 40 ? { left: 12, top: 47 } : undefined); // under the pill when the board is beside it
    const { x, y, w } = this.board.board;
    const pixels = Math.round(w * dprOf());
    if (this.canvas.width !== pixels) {
      this.canvas.width = pixels;
      this.canvas.height = pixels;
      this.remakeBoardTexture();
    }
    this.boardImage?.setPosition(x + w / 2, y + w / 2).setDisplaySize(w, w);
    this.render();
  };

  /** Not while a friend is here, or on the way. */
  private placeInvite(spot?: { left: number; top: number }): void {
    placeInviteKey(this.table ? null : spot, () => this.openTable(null));
  }

  // ---------------------------------------------------------------- boxes and teardown

  private openPanel(spec: GamePanelSpec): void {
    this.chatInput?.close();
    this.closePanel();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private onShutdown = (): void => {
    this.table?.leave();
    this.table = null;
    this.stopComputer();
    this.clearChat();
    this.ai?.destroy();
    this.ai = null;
    this.menus = null;
    this.host = null;
    this.gameNumber++;
    this.scale.off('resize', this.layout, this);
    this.game.events.off(Phaser.Core.Events.RESUME, this.onResumed, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointerup', this.onPointerUp, this);
    this.input.keyboard?.off('keydown-ESC', this.onEscape, this);
    this.input.keyboard?.off('keydown', this.onChatKey, this);
    this.game.canvas.removeEventListener('touchstart', this.onCanvasTouchStart);
    this.game.canvas.removeEventListener('touchend', this.onCanvasTouchEnd);
    this.chatInput?.destroy();
    this.chatInput = null;
    this.closePanel();
    this.hud?.clear();
    this.hud = null;
    if (this.textures.exists(BOARD_KEY)) this.textures.remove(BOARD_KEY);
    this.boardTexture = null;
    this.boardImage = null;
    this.canvas = null;
    this.cover = null;
    this.board = null;
    this.match = null;
    this.clock = null;
  };
}
