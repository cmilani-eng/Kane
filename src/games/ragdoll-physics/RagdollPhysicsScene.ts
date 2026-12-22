/**
 * Ragdoll Physics — the Phaser scene. The room is simulated in ragdollWorld.ts, points and goals
 * are judged in ragdollReferee.ts, hands are in ragdollHands.ts, drawing in ragdollView.ts,
 * ragdollEffects.ts and ragdollHud.ts, the boxes' words in ragdollPanels.ts and saved progress in
 * ragdollStore.ts. This file wires them together: time, input, the buttons and the boxes.
 *
 * It runs its own Matter engine, taken from Phaser, and turns on no Phaser physics. It listens
 * for key presses without capturing any key, so no other game's typing is ever affected.
 *
 * Called by: src/games/ragdoll-physics/index.ts (registry), src/main.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { isPhoneSizedScreen } from '../../presentation/ui/screenSize';
import { BOSS_SKIN, roleOf, type DummyChoice, type Section } from './ragdollDummies';
import { RagdollEffects } from './ragdollEffects';
import type { SimEvent } from './ragdollEntities';
import { Hands, type Told } from './ragdollHands';
import { RagdollHud, type HudState } from './ragdollHud';
import { inBox, ragdollLayout, toRoom, type HudButton, type RagdollLayout } from './ragdollLayout';
import type { MatterLib, Vec } from './ragdollMatter';
import { bossPanel, goalsPanel, startPanel, unlockPanel } from './ragdollPanels';
import { Referee, type Award } from './ragdollReferee';
import {
  GOALS,
  ITEM_IDS,
  PRICES,
  TOOLS,
  completeGoal,
  earn,
  emptyProgress,
  gravityPull,
  isItem,
  isUnlocked,
  nextGravity,
  nextLocked,
  unlock,
  type GravityId,
  type ItemId,
  type Progress,
  type Tool,
} from './ragdollRules';
import { RagdollShow } from './ragdollShow';
import { RagdollSounds } from './ragdollSounds';
import { loadProgress, saveProgress } from './ragdollStore';
import { goalNameKey, hintKey, toolKey, type PricedItem } from './ragdollText';
import { dropTextures } from './ragdollTextures';
import { RagdollView } from './ragdollView';
import { RagdollWorld, STEP_MS } from './ragdollWorld';
import { reportPlay } from '../../scoreboard/scoreboard';

const PAGE_COLOR = 0x0a1628;
const SLOW_MOTION = 0.25;
/** After a stall, catch up at most this far in one frame instead of spiralling. */
const MOST_STEPS = 20;
const SAVE_EVERY_MS = 1500;
/** Finger and mouse are allowed to miss by this many screen pixels. */
const REACH = { touch: 16, mouse: 5 };

type Phase = 'start' | 'play' | 'goals' | 'unlock' | 'boss';

/** The Matter.js that ships inside Phaser. */
const matter = (): MatterLib => (Phaser.Physics.Matter as unknown as { Matter: MatterLib }).Matter;

export class RagdollPhysicsScene extends Phaser.Scene {
  private phase: Phase = 'start';
  private progress: Progress = emptyProgress();
  private tool: Tool = 'dummy';
  /** Which dummy the dummy tool puts down, and whether the row for choosing one is open. */
  private dummy: DummyChoice = 'mix';
  private section: Section = 'normal';
  private choosing = true;
  private paused = false;
  private slow = false;
  private gravity: GravityId = 'earth';
  private standing = true;
  /** Simulated time not yet spent on sub-steps, in milliseconds. */
  private acc = 0;
  /** What happened while paused, kept for the referee. */
  private waiting: SimEvent[] = [];
  private unsaved = false;
  private sinceSave = 0;
  private goalPage = 0;
  /** The locked object the player was last told they can afford. */
  private offered: ItemId | null = null;
  private welcomed = false;

  private world: RagdollWorld | null = null;
  private referee = new Referee();
  private layout: RagdollLayout = ragdollLayout(800, 600);
  private view: RagdollView | null = null;
  private effects: RagdollEffects | null = null;
  private show: RagdollShow | null = null;
  private hud: RagdollHud | null = null;
  private hands: Hands | null = null;
  private panel: GamePanel | null = null;
  private readonly sounds = new RagdollSounds();

  constructor() {
    super('RagdollPhysics');
  }

  create(): void {
    // Phaser reuses the scene object, so everything is set afresh here.
    this.phase = 'start';
    this.tool = 'dummy';
    this.dummy = 'mix';
    this.section = 'normal';
    this.choosing = true;
    this.paused = false;
    this.slow = false;
    this.gravity = 'earth';
    this.standing = true;
    this.acc = 0;
    this.waiting = [];
    this.unsaved = false;
    this.sinceSave = 0;
    this.goalPage = 0;
    this.welcomed = false;
    this.progress = loadProgress();
    this.offered = this.affordable();
    this.sounds.enabled = this.progress.sound;
    this.referee = new Referee(this.progress.goals);

    this.cameras.main.setBackgroundColor(PAGE_COLOR);
    this.layout = ragdollLayout(Math.max(320, this.scale.width), Math.max(320, this.scale.height));
    this.world = new RagdollWorld(matter(), this.layout.worldW, this.layout.worldH);
    this.view = new RagdollView(this);
    this.view.setLayout(this.layout);
    this.effects = new RagdollEffects(this, this.view.effectLayer);
    this.effects.fitTo(this.layout.worldW, this.layout.worldH);
    this.show = new RagdollShow(this.effects, this.sounds);
    this.hud = new RagdollHud(
      this,
      (tool) => this.pickTool(tool),
      (button) => this.pressButton(button),
      (choice) => this.pickDummy(choice),
      (section) => this.pickSection(section),
    );
    this.hud.build(this.layout);
    this.hands = new Hands({
      world: () => this.room(),
      tool: () => this.tool,
      dummy: () => this.dummy,
      paused: () => this.paused,
      tell: (told) => this.answer(told),
    });
    // Phaser tells the pill about any release over it, so a drag from the room let go there must not leave the game.
    createBackPill(this, `← ${t('hub.title')}`, () => {
      if (!this.hands?.busy()) this.scene.start('GamePicker');
    });

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.input.on('wheel', this.onWheel, this);
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.game.canvas.addEventListener('contextmenu', this.noMenu);
    this.game.events.on(Phaser.Core.Events.BLUR, this.letGo, this);
    window.addEventListener('pagehide', this.flush);
    this.scale.on('resize', this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.showStart();
  }

  private room(): RagdollWorld {
    if (!this.world) throw new Error('The room is closed');
    return this.world;
  }

  // ---------------------------------------------------------------- time

  update(_time: number, delta: number): void {
    const world = this.world;
    if (!world || !this.view || !this.effects || !this.hud || !this.show) return;
    const ms = Math.min(delta, 100);
    const running = this.phase === 'play' && !this.paused;
    const passed = running ? ms * (this.slow ? SLOW_MOTION : 1) : 0;

    if (running) this.advance(world, passed, ms);
    else {
      // Taps still do things while paused: show them now and let the referee hear them later.
      const events = world.drain();
      this.show.play(events);
      this.waiting.push(...events.filter((event) => event.type !== 'impact'));
    }

    this.view.sync(world, passed, this.hands?.ropeWaiting() ?? null);
    const shake = this.effects.update(ms * (this.slow ? 0.45 : 1));
    this.view.shake(shake.x, shake.y);
    this.hud.update(this.hudState());
    this.hud.tick(ms);

    this.sinceSave += ms;
    if (this.unsaved && this.sinceSave >= SAVE_EVERY_MS) this.save();
  }

  private advance(world: RagdollWorld, passed: number, ms: number): void {
    this.acc += passed;
    let steps = Math.floor(this.acc / STEP_MS);
    if (steps > MOST_STEPS) {
      steps = MOST_STEPS;
      this.acc = 0;
    } else {
      this.acc -= steps * STEP_MS;
    }
    if (steps === 0) return;
    world.step(steps);
    const events = world.drain();
    this.show?.play(events);
    this.show?.trails(world, ms);
    if (events.some((event) => event.type === 'died')) this.hud?.toast(t('ragdoll.toast.died'), true);
    const heard = [...this.waiting, ...events];
    this.waiting = [];
    this.reward(this.referee.judge(heard, world.observe(), steps * STEP_MS, gravityPull(this.gravity)));
  }

  private reward(awards: readonly Award[]): void {
    for (const award of awards) {
      this.effects?.earned(award.at, award.stars);
      if (award.goal) {
        this.progress = completeGoal(this.progress, award.goal);
        this.effects?.confetti(award.at, 34);
        this.sounds.fanfare();
        this.hud?.toast(t('ragdoll.toast.goal', { name: t(goalNameKey(award.goal)), reward: award.stars }));
        this.save();
      } else {
        this.progress = earn(this.progress, award.stars);
        this.sounds.chime();
        this.unsaved = true;
      }
      this.hud?.hop();
    }
    if (awards.length === 0) return;
    const can = this.affordable();
    if (can && can !== this.offered) this.hud?.toast(t('ragdoll.toast.canUnlock', { name: t(toolKey(can)) }));
    this.offered = can;
  }

  /** The cheapest locked object, if there are stars enough for it. */
  private affordable(): ItemId | null {
    const next = nextLocked(this.progress);
    return next && this.progress.stars >= PRICES[next] ? next : null;
  }

  private readonly save = (): void => {
    saveProgress(this.progress);
    this.unsaved = false;
    this.sinceSave = 0;
  };

  /** On leaving: only writes if something is new, so an idle second tab cannot undo another's progress. */
  private readonly flush = (): void => {
    if (this.unsaved) this.save();
  };

  private hudState(): HudState {
    return {
      stars: this.progress.stars,
      goalsDone: this.progress.goals.length,
      goalsTotal: GOALS.length,
      tool: this.tool,
      dummy: this.dummy,
      choosing: this.phase === 'play' && this.tool === 'dummy' && this.choosing,
      section: this.section,
      locked: new Set(ITEM_IDS.filter((item) => !isUnlocked(this.progress, item))),
      paused: this.paused,
      slow: this.slow,
      gravity: this.gravity,
      standing: this.standing,
      sound: this.progress.sound,
      hint: this.paused ? `${t('ragdoll.paused')} ${t(hintKey(this.tool))}` : t(hintKey(this.tool)),
    };
  }

  // ---------------------------------------------------------------- buttons

  private pickTool(tool: Tool): void {
    if (this.phase !== 'play') return;
    this.sounds.click();
    if (isItem(tool) && !isUnlocked(this.progress, tool)) {
      this.showUnlock(tool as PricedItem);
      return;
    }
    // Pressing Dummy opens the row for choosing one; pressing it again puts the row away.
    this.choosing = tool !== 'dummy' || this.tool !== 'dummy' || !this.choosing;
    this.tool = tool;
    this.hands?.forgetRope();
  }

  private pickSection(section: Section): void {
    if (this.phase !== 'play') return;
    this.sounds.click();
    this.section = section;
  }

  private pickDummy(choice: DummyChoice): void {
    if (this.phase !== 'play') return;
    this.sounds.click();
    this.dummy = choice;
    if (this.layout.dummiesFold) this.choosing = false;
    const role = choice === 'mix' ? 'plain' : roleOf(choice);
    if (role !== 'plain') this.hud?.toast(t(`ragdoll.toast.${role}`), true);
  }

  private pressButton(button: HudButton): void {
    if (this.phase !== 'play') return;
    this.sounds.click();
    if (button === 'goals') {
      this.showGoals();
    } else if (button === 'pause') {
      this.paused = !this.paused;
      this.acc = 0;
    } else if (button === 'slow') {
      this.slow = !this.slow;
    } else if (button === 'gravity') {
      this.gravity = nextGravity(this.gravity);
      this.room().setGravity(gravityPull(this.gravity));
    } else if (button === 'stand') {
      this.standing = !this.standing;
      this.room().setStanding(this.standing);
      this.hud?.toast(t(this.standing ? 'ragdoll.toast.standing' : 'ragdoll.toast.floppy'), true);
    } else if (button === 'wave') {
      this.room().tsunami.start();
    } else if (button === 'erupt') {
      this.room().eruption.start();
    } else if (button === 'hurricane') {
      this.room().hurricane.start();
    } else if (button === 'hole') {
      this.room().hole.start();
    } else if (button === 'sound') {
      this.progress = { ...this.progress, sound: !this.progress.sound };
      this.sounds.enabled = this.progress.sound;
      this.sounds.click();
      this.save();
    } else {
      this.clearRoom();
    }
  }

  private clearRoom(): void {
    const world = this.room();
    this.letGo();
    this.hands?.forgetRope();
    const spots = [...world.figures.values()].map((figure) => ({ ...figure.rig.parts.chest.position }));
    spots.push(...[...world.things.values()].map((thing) => ({ ...thing.body.position })));
    world.clear();
    this.waiting = [];
    for (const spot of spots) this.effects?.smoke(spot, 6);
    if (spots.length > 0) this.sounds.vanish();
    this.hud?.toast(t('ragdoll.toast.cleared'), true);
  }

  /** A sound, a puff or a word of advice for what a hand just did. */
  private answer(told: Told): void {
    const effects = this.effects;
    switch (told.kind) {
      case 'placed':
        this.sounds.place();
        effects?.dust(told.at, 6);
        break;
      case 'removed':
        this.sounds.vanish();
        effects?.smoke(told.at, 8);
        effects?.confetti(told.at, 8);
        break;
      case 'balloon':
      case 'roped':
        this.sounds.tie();
        break;
      case 'rocket':
        this.sounds.fizz();
        break;
      case 'turned':
      case 'reversed':
        this.sounds.click();
        break;
      case 'magnet':
        this.sounds.click();
        effects?.ring(told.at, 80, told.on ? 0xff8f9c : 0x8a93a8);
        break;
      case 'rope-start':
        this.sounds.click();
        this.hud?.toast(t('ragdoll.toast.ropeStart'), true);
        break;
      case 'thrown':
        if (told.speed > 13) this.sounds.whoosh();
        break;
      case 'full':
        this.sounds.refuse();
        this.hud?.toast(t(told.figures ? 'ragdoll.toast.fullDummies' : 'ragdoll.toast.full'), true);
        break;
      case 'boss':
        this.showBoss(told.at);
        break;
      case 'need-target':
        this.hud?.toast(t('ragdoll.toast.needTarget'), true);
        break;
      case 'rope-bad':
        this.sounds.refuse();
        this.hud?.toast(t('ragdoll.toast.ropeBad'), true);
        break;
    }
  }

  // ---------------------------------------------------------------- input

  private reach(pointer: Phaser.Input.Pointer): number {
    return (pointer.wasTouch ? REACH.touch : REACH.mouse) / this.layout.unit;
  }

  private readonly onDown = (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    // A press on any button, box or the "← Games" pill belongs to it, not to the room.
    if (this.phase !== 'play' || over.length > 0 || !inBox(this.layout.stage, pointer.x, pointer.y)) return;
    const at = toRoom(this.layout, pointer.x, pointer.y);
    if (pointer.rightButtonDown()) {
      this.hands?.removeAt(at, this.reach(pointer));
      return;
    }
    this.hands?.down(pointer.id, at, { x: pointer.x, y: pointer.y }, performance.now(), this.reach(pointer));
  };

  private readonly onMove = (pointer: Phaser.Input.Pointer): void => {
    if (!pointer.isDown) return;
    const at = toRoom(this.layout, pointer.x, pointer.y);
    this.hands?.move(pointer.id, at, { x: pointer.x, y: pointer.y }, performance.now());
  };

  private readonly onUp = (pointer: Phaser.Input.Pointer): void => {
    const bin = this.layout.tools[TOOLS.indexOf('bin')];
    const at = toRoom(this.layout, pointer.x, pointer.y);
    this.hands?.up(pointer.id, at, performance.now(), inBox(bin, pointer.x, pointer.y));
  };

  private readonly onWheel = (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void => {
    if (this.phase !== 'play' || dy === 0 || !inBox(this.layout.stage, pointer.x, pointer.y)) return;
    this.hands?.wheel(toRoom(this.layout, pointer.x, pointer.y), dy, this.reach(pointer));
  };

  /** Plain key presses only: capturing a key would stop it being typed in every other game. */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (this.phase !== 'play') {
      if (this.phase === 'start' && key === ' ') this.resume();
      else if (this.phase !== 'start' && key === 'escape') this.resume();
      return;
    }
    const buttons: Record<string, HudButton> = { ' ': 'pause', p: 'pause', s: 'slow', g: 'gravity', u: 'stand', t: 'wave', v: 'erupt', h: 'hurricane', b: 'hole' };
    const tools: Record<string, Tool> = { escape: 'hand', delete: 'bin', backspace: 'bin' };
    const number = /^[1-9]$/.test(key) ? ITEM_IDS[Number(key) - 1] : undefined;
    if (buttons[key]) this.pressButton(buttons[key]);
    else if (tools[key]) this.pickTool(tools[key]);
    else if (number) this.pickTool(number);
    else return;
    event.preventDefault();
  };

  private readonly noMenu = (event: Event): void => event.preventDefault();

  private readonly letGo = (): void => {
    this.hands?.cancel();
  };

  private readonly onResize = (): void => {
    const { width, height } = this.scale;
    if (width < 1 || height < 1 || !this.view || !this.hud) return;
    this.letGo();
    this.layout = ragdollLayout(width, height);
    this.world?.resize(this.layout.worldW, this.layout.worldH);
    this.effects?.clear();
    this.effects?.fitTo(this.layout.worldW, this.layout.worldH);
    this.view.setLayout(this.layout);
    this.hud.build(this.layout);
  };

  // ---------------------------------------------------------------- boxes

  private openPanel(spec: GamePanelSpec): void {
    this.letGo();
    this.panel?.destroy();
    this.panel = new GamePanel(this, spec);
  }

  private showStart(): void {
    this.phase = 'start';
    const keys = !isPhoneSizedScreen(this.scale.width, this.scale.height);
    this.openPanel(startPanel(this.progress, keys, { start: () => this.resume(), goals: () => this.showGoals() }));
  }

  /** Closes any box and goes (back) into the lab. */
  private resume(): void {
    this.panel?.destroy();
    this.panel = null;
    this.phase = 'play';
    this.acc = 0;
    if (this.welcomed) return;
    this.welcomed = true;
    reportPlay('ragdoll-physics'); // one play per visit to the lab
    // Someone to experiment on drops in.
    const world = this.room();
    world.addFigure(world.width / 2, world.height * 0.42, 0);
    this.sounds.place();
  }

  private showGoals(): void {
    const from = this.phase;
    this.phase = 'goals';
    const perPage = this.scale.height < 700 ? 4 : 5;
    const draw = (): void => {
      this.openPanel(
        goalsPanel(this.progress, this.goalPage, perPage, {
          next: () => {
            this.goalPage++;
            draw();
          },
          back: () => (from === 'start' ? this.showStart() : this.resume()),
        }),
      );
    };
    draw();
  }

  private showUnlock(item: PricedItem): void {
    this.phase = 'unlock';
    this.openPanel(unlockPanel(item, this.progress, { buy: () => this.buy(item), back: () => this.resume() }));
  }

  private showBoss(at: Vec): void {
    this.phase = 'boss';
    const spawn = (): void => {
      this.resume();
      if (this.room().addFigure(at.x, at.y, BOSS_SKIN)) this.answer({ kind: 'placed', at });
    };
    this.openPanel(bossPanel({ spawn, back: () => this.resume() }));
  }

  private buy(item: PricedItem): void {
    const { progress, result } = unlock(this.progress, item);
    if (result !== 'unlocked') return;
    this.progress = progress;
    this.offered = this.affordable();
    this.save();
    this.tool = item;
    this.resume();
    this.sounds.fanfare();
    const world = this.room();
    this.effects?.confetti({ x: world.width / 2, y: world.height * 0.3 }, 70);
    this.hud?.toast(t('ragdoll.toast.unlocked', { name: t(toolKey(item)) }), true);
  }

  // ---------------------------------------------------------------- teardown

  private readonly onShutdown = (): void => {
    this.flush();
    this.input.off('pointerdown', this.onDown, this);
    this.input.off('pointermove', this.onMove, this);
    this.input.off('pointerup', this.onUp, this);
    this.input.off('pointerupoutside', this.onUp, this);
    this.input.off('wheel', this.onWheel, this);
    this.input.keyboard?.off('keydown', this.onKey, this);
    this.game.canvas.removeEventListener('contextmenu', this.noMenu);
    this.game.events.off(Phaser.Core.Events.BLUR, this.letGo, this);
    window.removeEventListener('pagehide', this.flush);
    this.scale.off('resize', this.onResize, this);
    this.panel?.destroy();
    this.panel = null;
    this.hands?.cancel();
    this.hands = null;
    this.hud?.destroy();
    this.hud = null;
    this.effects?.clear();
    this.effects = null;
    this.show = null;
    this.view?.destroy();
    this.view = null;
    this.world?.destroy();
    this.world = null;
    dropTextures(this);
  };
}
