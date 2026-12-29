/**
 * Ragdoll Physics — draws the room: the lab behind, a picture for every body (kept in step with
 * the simulation), and the moving details drawn live: strings and ropes, wind, magnet rings, the
 * trampoline mat, the spring, fan blades, belt arrows and turning handles.
 *
 * Called by: RagdollPhysicsScene.ts
 */
import Phaser from 'phaser';
import { LOOSE_SPRITES, balloonSprite, dummyPart, grown, rocketSprite, type Face } from './ragdollArt';
import { roleOf, sizeOf } from './ragdollDummies';
import { anchorPoint, type FigureEntity, type ThingEntity } from './ragdollEntities';
import { PART_NAMES, type PartName } from './ragdollFigure';
import { isDead } from './ragdollHealth';
import { FAN, MAGNET, TORNADO } from './ragdollForces';
import { FLOOR_PX, GADGET_SPRITES, cannonStand, handleSprite, paintRoom } from './ragdollGadgetArt';
import type { RagdollLayout } from './ragdollLayout';
import { ERUPTION } from './ragdollEruption';
import type { Storm } from './ragdollStorm';
import { TSUNAMI } from './ragdollTsunami';
import { add, circlePoints, fromAngle, length, rotate, scale, sub, toWorld, type Vec } from './ragdollMatter';
import { ART_SCALE, textureFor } from './ragdollTextures';
import { SEESAW_TALL, THING_SPECS, handlePoint, isGadget, type GadgetId, type LooseId } from './ragdollThings';
import type { RagdollWorld } from './ragdollWorld';

const ROOM_KEY = 'ragdoll-room';
/** A dummy laughs while it moves faster than this, and for a moment after. */
const WHEE_SPEED = 6.5;
const WHEE_MS = 450;
/** How long the health bar stays after a knock, in simulated time. */
const BAR_MS = 2400;

interface FigureView {
  images: Phaser.GameObjects.Image[];
  face: Face;
  frozen: boolean;
  wheeUntil: number;
}

interface ThingView {
  image: Phaser.GameObjects.Image;
  /** The cannon's stand, in front of its barrel. */
  stand: Phaser.GameObjects.Image | null;
}

export class RagdollView {
  /** Everything measured in world units hangs from here. */
  readonly root: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private room: Phaser.GameObjects.Image | null = null;
  private layout: RagdollLayout | null = null;

  private readonly air: Phaser.GameObjects.Graphics;
  private readonly gadgetLayer: Phaser.GameObjects.Container;
  private readonly detail: Phaser.GameObjects.Graphics;
  private readonly looseLayer: Phaser.GameObjects.Container;
  private readonly figureLayer: Phaser.GameObjects.Container;
  private readonly lines: Phaser.GameObjects.Graphics;
  private readonly balloonLayer: Phaser.GameObjects.Container;
  private readonly rocketLayer: Phaser.GameObjects.Container;
  private readonly flames: Phaser.GameObjects.Graphics;
  private readonly water: Phaser.GameObjects.Graphics;
  private readonly handleLayer: Phaser.GameObjects.Container;
  /** Effects go on top of everything in the room. */
  readonly effectLayer: Phaser.GameObjects.Container;

  private readonly figures = new Map<number, FigureView>();
  private readonly things = new Map<number, ThingView>();
  private readonly balloons = new Map<number, Phaser.GameObjects.Image>();
  private readonly rockets = new Map<number, Phaser.GameObjects.Image>();
  private readonly handles = new Map<number, Phaser.GameObjects.Image>();
  /** Time the moving details run on; it stops while the room is paused. */
  private clock = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.air = scene.add.graphics();
    this.gadgetLayer = scene.add.container(0, 0);
    this.detail = scene.add.graphics();
    this.looseLayer = scene.add.container(0, 0);
    this.figureLayer = scene.add.container(0, 0);
    this.lines = scene.add.graphics();
    this.balloonLayer = scene.add.container(0, 0);
    this.flames = scene.add.graphics();
    this.rocketLayer = scene.add.container(0, 0);
    this.water = scene.add.graphics();
    this.handleLayer = scene.add.container(0, 0);
    this.effectLayer = scene.add.container(0, 0);
    this.root = scene.add
      .container(0, 0, [
        this.air,
        this.gadgetLayer,
        this.detail,
        this.looseLayer,
        this.figureLayer,
        this.lines,
        this.balloonLayer,
        this.flames,
        this.rocketLayer,
        this.water,
        this.handleLayer,
        this.effectLayer,
      ])
      .setDepth(2);
  }

  /** Repaints the lab for a new screen size. */
  setLayout(layout: RagdollLayout): void {
    this.layout = layout;
    const { stage, unit } = layout;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(stage.w * ratio));
    canvas.height = Math.max(1, Math.round(stage.h * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.scale(ratio, ratio);
    paintRoom(ctx, stage.w, stage.h, stage.h - FLOOR_PX, unit);
    this.room?.destroy();
    this.room = null;
    if (this.scene.textures.exists(ROOM_KEY)) this.scene.textures.remove(ROOM_KEY);
    this.scene.textures.addCanvas(ROOM_KEY, canvas);
    this.room = this.scene.add.image(stage.x, stage.y, ROOM_KEY).setOrigin(0).setDisplaySize(stage.w, stage.h).setDepth(0);
    this.root.setPosition(stage.x, stage.y).setScale(unit);
  }

  /** Nudges the whole room, for the thump of a heavy landing. */
  shake(x: number, y: number): void {
    if (this.layout) this.root.setPosition(this.layout.stage.x + x, this.layout.stage.y + y);
  }

  private image(layer: Phaser.GameObjects.Container, key: string): Phaser.GameObjects.Image {
    const image = this.scene.add.image(0, 0, key).setScale(1 / ART_SCALE);
    layer.add(image);
    return image;
  }

  /** Drops the pictures of things that are no longer in the room. */
  private prune<T>(views: Map<number, T>, alive: ReadonlyMap<number, unknown> | Set<number>, destroy: (view: T) => void): void {
    for (const [id, view] of views) {
      if (alive.has(id)) continue;
      destroy(view);
      views.delete(id);
    }
  }

  sync(world: RagdollWorld, ms: number, ropeStart: Vec | null): void {
    this.clock += ms;
    this.air.clear();
    this.detail.clear();
    this.lines.clear();
    this.flames.clear();
    this.syncThings(world);
    this.syncFigures(world);
    this.syncBalloons(world);
    this.syncRockets(world);
    this.drawRopes(world, ropeStart);
    this.drawWave(world);
    this.drawLava(world);
    this.drawStorm(world.hurricane, world.width, world.height);
    this.drawHole(world.hole, world.width, world.height);
  }

  // ---------------------------------------------------------------- dummies, objects, balloons

  private syncFigures(world: RagdollWorld): void {
    this.prune(this.figures, world.figures, (view) => view.images.forEach((image) => image.destroy()));
    for (const figure of world.figures.values()) {
      let view = this.figures.get(figure.id);
      if (!view) {
        const images = PART_NAMES.map((part) =>
          this.image(this.figureLayer, this.partPicture(figure, part, 'smile')),
        );
        view = { images, face: 'smile', frozen: false, wheeUntil: 0 };
        this.figures.set(figure.id, view);
      }
      this.face(world, figure, view);
      // One being swallowed shrinks towards its chest. Big dummies have pictures of their own size.
      const left = 1 - 0.85 * figure.swallowed;
      const zoom = (left * figure.rig.size) / (sizeOf(figure.skin) * ART_SCALE);
      const middle = figure.rig.parts.chest.position;
      // In front of the boss's face, whichever of the two came first.
      // The wrestler's face stays in front of whoever lies across its shoulders.
      if (figure.swallowed > 0 || roleOf(figure.skin) === 'wrestler') for (const image of view.images) this.figureLayer.bringToTop(image);
      figure.rig.list.forEach((body, i) => {
        const at = add(middle, scale(sub(body.position, middle), left));
        view.images[i].setPosition(at.x, at.y).setRotation(body.angle).setScale(zoom);
      });
      this.healthBar(world, figure);
    }
  }

  /** For a moment after a hard knock, shows how much more a dummy can take. */
  private healthBar(world: RagdollWorld, figure: FigureEntity): void {
    if (isDead(figure) || figure.health >= figure.full || world.time - figure.hurtAt > BAR_MS) return;
    const head = figure.rig.parts.head.position;
    const x = head.x - 18;
    const y = Math.max(4, head.y - 28 * figure.rig.size);
    const left = figure.health / figure.full;
    this.lines.fillStyle(0x0a1628, 0.85);
    this.lines.fillRect(x, y, 36, 8);
    this.lines.fillStyle(left > 0.6 ? 0x7ee081 : left > 0.3 ? 0xffd23f : 0xff5d73, 1);
    this.lines.fillRect(x + 2, y + 2, 32 * left, 4);
  }

  private face(world: RagdollWorld, figure: FigureEntity, view: FigureView): void {
    const speed = length(world.M.Body.getVelocity(figure.rig.parts.chest));
    if (speed > WHEE_SPEED) view.wheeUntil = this.clock + WHEE_MS;
    const face: Face = isDead(figure) ? 'out' : this.clock < view.wheeUntil ? 'whee' : 'smile';
    const frozen = figure.chillMs > 0;
    if (face === view.face && frozen === view.frozen) return;
    view.face = face;
    view.frozen = frozen;
    // Its colours fade too, until a medic comes by; one that is frozen turns blue.
    for (const image of view.images) {
      if (face === 'out') image.setTint(0xb9c0d4);
      else if (frozen) image.setTint(0x7fd0ff);
      else image.clearTint();
    }
    view.images[PART_NAMES.indexOf('head')].setTexture(this.partPicture(figure, 'head', face));
  }

  private partPicture({ skin }: FigureEntity, part: PartName, face: Face): string {
    return textureFor(this.scene, `part-${skin}-${part}-${face}`, grown(dummyPart(part, skin, face), sizeOf(skin)));
  }

  private syncThings(world: RagdollWorld): void {
    this.prune(this.things, world.things, (view) => {
      view.image.destroy();
      view.stand?.destroy();
    });
    this.prune(this.handles, world.things, (handle) => handle.destroy());
    for (const thing of world.things.values()) {
      let view = this.things.get(thing.id);
      if (!view) view = this.makeThing(thing);
      const { x, y } = thing.body.position;
      if (thing.item === 'cannon') {
        // The barrel jumps back as it fires.
        const kick = scale(fromAngle(thing.angle), -9 * thing.pulse);
        view.image.setPosition(x + kick.x, y + kick.y).setRotation(thing.angle);
        view.stand?.setPosition(x, y);
      } else {
        // Most gadgets are drawn at the angle they were set to; a spinner is wherever it has got to.
        const set = isGadget(thing.item) && thing.item !== 'spinner';
        const turn = set ? (thing.item === 'magnet' ? 0 : thing.angle) : thing.body.angle;
        view.image.setPosition(x, y).setRotation(thing.item === 'portal' ? this.clock / 500 : turn);
        // A bumper or portal swells for a moment as it sends something off.
        if (thing.item === 'bumper' || thing.item === 'portal') view.image.setScale((1 + 0.2 * thing.pulse) / ART_SCALE);
        // Something about to disappear blinks first.
        const life = THING_SPECS[thing.item].life;
        const leaving = life !== undefined && thing.age > life * 1000 - 900;
        view.image.setAlpha(leaving && Math.floor(thing.age / 110) % 2 === 0 ? 0.35 : 1);
      }
      this.drawDetail(thing);
      const handle = this.handles.get(thing.id);
      if (handle) {
        const at = handlePoint(thing.item, thing.body.position, thing.angle);
        handle.setPosition(at.x, at.y);
      }
    }
  }

  private makeThing(thing: ThingEntity): ThingView {
    const gadget = isGadget(thing.item);
    const sprite = gadget ? GADGET_SPRITES[thing.item as GadgetId] : LOOSE_SPRITES[thing.item as LooseId];
    const layer = gadget ? this.gadgetLayer : this.looseLayer;
    const view: ThingView = {
      image: this.image(layer, textureFor(this.scene, `thing-${thing.item}`, sprite)),
      stand: thing.item === 'cannon' ? this.image(layer, textureFor(this.scene, 'cannon-stand', cannonStand)) : null,
    };
    this.things.set(thing.id, view);
    if (THING_SPECS[thing.item].handle > 0) {
      const handle = this.image(this.handleLayer, textureFor(this.scene, 'handle', handleSprite)).setAlpha(0.85);
      this.handles.set(thing.id, handle);
    }
    return view;
  }

  private syncBalloons(world: RagdollWorld): void {
    this.prune(this.balloons, world.balloons, (image) => image.destroy());
    for (const balloon of world.balloons.values()) {
      let image = this.balloons.get(balloon.id);
      if (!image) {
        const key = textureFor(this.scene, `balloon-${balloon.color % 6}`, balloonSprite(balloon.color));
        image = this.image(this.balloonLayer, key);
        this.balloons.set(balloon.id, image);
      }
      // A balloon leans with the pull of its string.
      const pull = sub(balloon.body.position, anchorPoint(balloon.rope.b));
      const lean = Math.atan2(pull.x, Math.max(12, -pull.y)) * 0.8;
      image.setPosition(balloon.body.position.x, balloon.body.position.y).setRotation(lean);
    }
  }

  private syncRockets(world: RagdollWorld): void {
    const alive = new Set(world.rockets.map((rocket) => rocket.id));
    this.prune(this.rockets, alive, (image) => image.destroy());
    for (const rocket of world.rockets) {
      const loose = rocket.owner.kind === 'thing' && rocket.owner.item === 'firework';
      const at = toWorld(rocket.body, rocket.at);
      const own = rotate(rocket.aim, rocket.body.angle);
      const heading = rocket.owner.kind === 'figure' ? add({ x: 0, y: -0.68 }, scale(own, 0.32)) : own;
      const way = scale(heading, 1 / (length(heading) || 1));
      if (!loose) {
        let image = this.rockets.get(rocket.id);
        if (!image) {
          image = this.image(this.rocketLayer, textureFor(this.scene, 'rocket', rocketSprite)).setScale(0.8 / ART_SCALE);
          this.rockets.set(rocket.id, image);
        }
        image.setPosition(at.x, at.y).setRotation(Math.atan2(way.y, way.x) + Math.PI / 2);
      }
      const tail = add(loose ? rocket.body.position : at, scale(way, loose ? -24 : -18));
      if (rocket.fuseMs > 0) {
        // The fuse sputters before it goes.
        this.flames.fillStyle(0xfff3b0, 1);
        const flick = Math.sin(this.clock / 28) * 3;
        this.flames.fillPoints(circlePoints(tail.x + flick, tail.y, 2.4, 6) as Phaser.Math.Vector2[], true);
        this.flames.fillPoints(circlePoints(tail.x - flick, tail.y + 4, 1.6, 6) as Phaser.Math.Vector2[], true);
      } else {
        this.drawFlame(tail, way);
      }
    }
  }

  private drawFlame(tail: Vec, way: Vec): void {
    const side = { x: -way.y, y: way.x };
    const flick = 1 + Math.sin(this.clock / 23) * 0.22 + Math.sin(this.clock / 11) * 0.12;
    for (const [color, wide, long] of [
      [0xff7a1f, 7.5, 34],
      [0xffd23f, 4.8, 23],
      [0xfff8d6, 2.4, 12],
    ]) {
      const tip = add(tail, scale(way, -long * flick));
      const left = add(tail, scale(side, wide));
      const right = add(tail, scale(side, -wide));
      this.flames.fillStyle(color, 0.95);
      this.flames.fillTriangle(left.x, left.y, right.x, right.y, tip.x, tip.y);
    }
  }

  // ---------------------------------------------------------------- live details

  private drawDetail(thing: ThingEntity): void {
    const { position } = thing.body;
    const at = (x: number, y: number): Vec => add(position, rotate({ x, y }, thing.angle));
    const line = (points: Vec[], width: number, color: number, alpha = 1): void => {
      this.detail.lineStyle(width, color, alpha);
      this.detail.beginPath();
      points.forEach((p, i) => (i === 0 ? this.detail.moveTo(p.x, p.y) : this.detail.lineTo(p.x, p.y)));
      this.detail.strokePath();
    };

    if (thing.item === 'trampoline') {
      // The mat dips as something lands, deepest in the middle.
      const dip = thing.pulse * 17;
      const mat = Array.from({ length: 13 }, (_, i) => {
        const x = -52 + (i * 104) / 12;
        return at(x, -3 + dip * (1 - (x / 52) ** 2));
      });
      line(mat, 7, 0x1d4fa8);
      line(mat, 3.4, 0xe9f4ff);
    } else if (thing.item === 'spring') {
      const lift = thing.pulse * 15;
      const coil = Array.from({ length: 8 }, (_, i) => at(i % 2 === 0 ? -17 : 17, 9 - (i / 7) * (11 + lift)));
      line(coil, 3.6, 0xd5deef);
      const plate = [at(-32, -7 - lift), at(32, -7 - lift), at(32, 0 - lift), at(-32, 0 - lift)];
      this.detail.fillStyle(0xff5d73, 1);
      this.detail.fillPoints(plate as Phaser.Math.Vector2[], true);
      line([...plate, plate[0]], 1.6, 0x6f1424);
    } else if (thing.item === 'fan') {
      this.drawFan(thing, at, line);
    } else if (thing.item === 'magnet') {
      this.drawMagnet(thing);
    } else if (thing.item === 'seesaw') {
      const { x, y } = position;
      this.detail.fillStyle(0x7c87a3, 1).fillTriangle(x, y, x + 24, y + SEESAW_TALL, x - 24, y + SEESAW_TALL);
      this.detail.lineStyle(1.8, 0x232838, 1).strokeTriangle(x, y, x + 24, y + SEESAW_TALL, x - 24, y + SEESAW_TALL);
    } else if (thing.item === 'tornado') {
      // Rings, wider and wider upwards, swaying as they turn.
      for (let i = 0; i < 16; i++) {
        const up = i / 15;
        const wide = 14 + up * (TORNADO.half - 25);
        const x = position.x + Math.sin(this.clock / 170 - i * 0.55) * (4 + 12 * up);
        const ring = circlePoints(0, 0, wide, 28).map((p) => ({ x: x + p.x, y: position.y - 8 - up * (TORNADO.reach - 70) + p.y * 0.2 }));
        this.air.lineStyle(3.4, 0xcfeaff, 0.6 - 0.4 * up);
        this.air.strokePoints(ring as Phaser.Math.Vector2[], true, true);
      }
    } else if (thing.item === 'conveyor') {
      const gap = 30;
      const shift = (((this.clock * 0.11 * thing.dir) % gap) + gap) % gap;
      for (let x = -86 + shift; x <= 84; x += gap) {
        line([at(x - 4 * thing.dir, -9), at(x + 4 * thing.dir, -4.5), at(x - 4 * thing.dir, 0)], 3, 0x9dff6a, 0.9);
      }
    }
  }

  private drawFan(thing: ThingEntity, at: (x: number, y: number) => Vec, line: (p: Vec[], w: number, c: number, a?: number) => void): void {
    const spin = this.clock / 38;
    for (const offset of [0, 2.1, 4.2]) {
      const reach = Math.sin(spin + offset) * 27;
      line([at(5, 0), at(7, reach)], 7.5, 0x8fd8ff, 0.85);
    }
    this.detail.fillStyle(0x2a4a78, 1);
    const hub = at(6, 0);
    this.detail.fillPoints(circlePoints(hub.x, hub.y, 5, 10) as Phaser.Math.Vector2[], true);
    // Wind: short streaks that travel out and fade.
    const along = fromAngle(thing.angle);
    const across = { x: -along.y, y: along.x };
    for (let i = 0; i < 12; i++) {
      const far = ((this.clock * 0.34 + i * 97) % (FAN.reach - 40)) + 26;
      const side = (((i * 53) % 100) / 100 - 0.5) * 2 * (FAN.half - 14);
      const start = add(thing.body.position, add(scale(along, far), scale(across, side)));
      const end = add(start, scale(along, 22));
      this.air.lineStyle(2.4, 0xcfeaff, 0.5 * (1 - far / FAN.reach));
      this.air.lineBetween(start.x, start.y, end.x, end.y);
    }
  }

  private drawMagnet(thing: ThingEntity): void {
    const view = this.things.get(thing.id);
    if (view) {
      if (thing.on) view.image.clearTint();
      else view.image.setTint(0x8a93a8);
    }
    if (!thing.on) return;
    const { x, y } = thing.body.position;
    // Rings closing in, to show which way it pulls.
    for (let i = 0; i < 3; i++) {
      const phase = 1 - ((this.clock / 1500 + i / 3) % 1);
      this.air.lineStyle(2, 0xff8f9c, 0.34 * (1 - phase));
      this.air.strokePoints(circlePoints(x, y, 34 + phase * (MAGNET.reach - 60), 40) as Phaser.Math.Vector2[], true, true);
    }
  }

  private drawRopes(world: RagdollWorld, ropeStart: Vec | null): void {
    for (const rope of world.ropes.values()) {
      const a = anchorPoint(rope.a);
      const b = anchorPoint(rope.b);
      if (rope.chain) {
        // A seesaw's pin has no length, and is part of its picture.
        if (rope.length > 0) this.drawChain(a, b);
        continue;
      }
      // A slack rope hangs in a curve.
      const slack = Math.max(0, rope.length - length(sub(b, a)));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + Math.min(70, slack * 0.7) };
      const curve = Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        return {
          x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mid.x + t * t * b.x,
          y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * mid.y + t * t * b.y,
        };
      });
      for (const [width, color, alpha] of rope.string
        ? [[1.6, 0xeaf2ff, 0.85]]
        : [
            [5.6, 0x6b4620, 1],
            [3, 0xdbac6c, 1],
          ]) {
        this.lines.lineStyle(width, color, alpha);
        this.lines.beginPath();
        curve.forEach((p, i) => (i === 0 ? this.lines.moveTo(p.x, p.y) : this.lines.lineTo(p.x, p.y)));
        this.lines.strokePath();
      }
      if (rope.string) continue;
      for (const [end, anchor] of [
        [a, rope.a],
        [b, rope.b],
      ] as const) {
        this.lines.fillStyle(anchor.body ? 0x6b4620 : 0xcfd9ee, 1);
        this.lines.fillPoints(circlePoints(end.x, end.y, anchor.body ? 4 : 5.5, 10) as Phaser.Math.Vector2[], true);
      }
    }
    if (ropeStart) {
      this.lines.lineStyle(3, 0xffe28a, 0.65 + 0.35 * Math.sin(this.clock / 130));
      this.lines.strokePoints(circlePoints(ropeStart.x, ropeStart.y, 12, 16) as Phaser.Math.Vector2[], true, true);
    }
  }

  /** A wrecking ball's chain, link by link from the ball up to a hook on a bracket. */
  private drawChain(ball: Vec, hook: Vec): void {
    const span = sub(hook, ball);
    const long = length(span) || 1;
    const along = scale(span, 1 / long);
    // It stops at the shackle on top of the ball.
    const from = add(ball, scale(along, 27));
    this.lines.lineStyle(2.6, 0x5a6480, 1);
    this.lines.lineBetween(from.x, from.y, hook.x, hook.y);
    this.lines.lineStyle(2, 0xc9d2e8, 1);
    for (let far = 31; far < long - 4; far += 11) {
      const at = add(ball, scale(along, far));
      this.lines.strokePoints(circlePoints(at.x, at.y, 3.4, 8) as Phaser.Math.Vector2[], true, true);
    }
    this.lines.fillStyle(0x8f9ab5, 1);
    this.lines.fillRect(hook.x - 11, hook.y - 7, 22, 5);
    this.lines.fillStyle(0xe4e9f6, 1);
    this.lines.fillPoints(circlePoints(hook.x, hook.y, 4.6, 10) as Phaser.Math.Vector2[], true);
  }

  /** The tsunami: a steep front curling over at the crest, with the water sloping away behind it. */
  private drawWave(world: RagdollWorld): void {
    this.water.clear();
    const { front, crest } = world.tsunami;
    if (front === null) return;
    const floor = world.height;
    const tall = floor - crest;
    const back = (share: number): Vec[] =>
      Array.from({ length: 49 }, (_, i) => {
        const u = i / 48;
        const slope = Math.cos((u * Math.PI) / 2) ** 1.3;
        const ripple = Math.sin(this.clock / 110 + i * 0.45) * 7 * slope;
        return { x: front - 46 - u * (TSUNAMI.length - 46), y: Math.min(floor, floor - tall * share * slope + ripple) };
      });
    // Up the hollow face, out to the tip of the curl, then over the top.
    const curve = (points: [number, number][]): Vec[] =>
      new Phaser.Curves.Spline(points.map(([x, up]) => new Phaser.Math.Vector2(front + x, floor - tall * up))).getPoints(28);
    const hollow = curve([[8, 0], [-20, 0.2], [-34, 0.45], [-28, 0.68], [-4, 0.79], [26, 0.76]]);
    const curl = curve([[26, 0.76], [22, 0.88], [-6, 0.98], [-46, 1]]);
    const top = back(1);
    const end = { x: front - TSUNAMI.length, y: floor };
    this.water.fillStyle(0x1f7fd0, 0.78);
    this.water.fillPoints([...hollow, ...curl, ...top, end] as Phaser.Math.Vector2[], true);
    // Darker low down, its front following the hollow face.
    this.water.fillStyle(0x0f5aa6, 0.5);
    this.water.fillPoints([...hollow.slice(0, 15), ...back(0.45), end] as Phaser.Math.Vector2[], true);
    // Foam along the crest.
    this.water.lineStyle(7, 0xeaf8ff, 0.95);
    this.water.strokePoints([...curl, ...top.slice(0, 28)] as Phaser.Math.Vector2[]);
    this.water.fillStyle(0xffffff, 0.9);
    for (let i = 0; i < 7; i++) {
      const size = 7 + 4 * Math.sin(this.clock / 90 + i * 2);
      const at = curl[i * 4];
      this.water.fillPoints(circlePoints(at.x + Math.sin(i * 5) * 9, at.y + Math.cos(i * 3) * 8, size, 12) as Phaser.Math.Vector2[], true);
    }
  }

  /** The hurricane: arms of cloud winding out from the eye and turning with the wind. */
  private drawStorm({ strength }: Storm, width: number, height: number): void {
    if (strength <= 0) return;
    this.water.fillStyle(0x0c1830, 0.35 * strength).fillRect(0, 0, width, height);
    const turn = this.clock / 260;
    for (let arm = 0; arm < 10; arm++) {
      const cloud = arm % 2 === 0;
      const line: { x: number; y: number }[] = [];
      for (let i = 0; i <= 26; i++) {
        const out = 0.13 + (i / 26) * 0.5;
        const angle = turn + (arm * Math.PI) / 5 - i * 0.11;
        line.push({ x: width / 2 + Math.cos(angle) * width * out, y: height / 2 + Math.sin(angle) * height * out });
      }
      this.water.lineStyle(cloud ? 20 : 4, cloud ? 0x9fc4e6 : 0xffffff, (cloud ? 0.24 : 0.5) * strength);
      this.water.strokePoints(line as Phaser.Math.Vector2[], false);
    }
  }

  /** The black hole: glowing rings falling in towards a dark middle that hides whatever is inside. */
  private drawHole({ strength }: Storm, width: number, height: number): void {
    if (strength <= 0) return;
    const x = width / 2;
    const y = height / 2;
    const size = (95 + 4 * Math.sin(this.clock / 110)) * strength;
    this.water.fillStyle(0x05030c, 0.4 * strength).fillRect(0, 0, width, height);
    for (let i = 0; i < 6; i++) {
      const fall = (this.clock / 1400 + i / 6) % 1;
      this.water.lineStyle(3 + 5 * fall, i % 2 === 0 ? 0xc59bff : 0xff9a4a, 0.7 * fall * strength);
      this.water.strokePoints(circlePoints(x, y, size + (1 - fall) * 230, 40) as Phaser.Math.Vector2[], true, true);
    }
    this.water.fillStyle(0xffb04a, 0.9).fillPoints(circlePoints(x, y, size + 7, 40) as Phaser.Math.Vector2[], true);
    this.water.fillStyle(0x05030c, 1).fillPoints(circlePoints(x, y, size, 40) as Phaser.Math.Vector2[], true);
  }

  /** Lava spouting from the floor, which glows while the eruption lasts. */
  private drawLava(world: RagdollWorld): void {
    const { left, spouts } = world.eruption;
    const floor = world.height;
    if (left > 0) {
      const glow = 0.5 + 0.15 * Math.sin(this.clock / 90);
      this.water.fillGradientStyle(0xff7a1f, 0xff7a1f, 0xff3b1f, 0xff3b1f, 0, 0, glow, glow);
      this.water.fillRect(0, floor - 70, world.width, 70);
    }
    for (const { x, age } of spouts) {
      const u = age / ERUPTION.spoutMs;
      const tall = Math.sin(Math.PI * Math.min(1, u * 1.1)) * Math.min(260, floor * 0.5);
      for (const [color, wide] of [
        [0xff4a1f, 26],
        [0xff9a2f, 17],
        [0xffe06a, 8],
      ]) {
        const sway = Math.sin(this.clock / 60 + x) * 5;
        const edge = [-1, -0.45, 0, 0.45, 1].map((s) => ({ x: x + s * wide + sway * (1 - Math.abs(s)), y: floor - tall * (1 - s * s) * (wide / 40 + 0.35) }));
        this.water.fillStyle(color, 0.92).fillPoints(edge as Phaser.Math.Vector2[], true);
      }
      // Drops thrown out to either side.
      const t = age / 1000;
      for (let i = 0; i < 9; i++) {
        const drop = { x: x + (i - 4) * 62 * t, y: floor - (430 + ((i * 53) % 170)) * t + 700 * t * t };
        if (drop.y > floor) continue;
        this.water.fillStyle(i % 2 === 0 ? 0xff7a1f : 0xffd23f, 1 - u * 0.5);
        this.water.fillPoints(circlePoints(drop.x, drop.y, 4 + (i % 3) * 2, 10) as Phaser.Math.Vector2[], true);
      }
    }
  }

  destroy(): void {
    this.root.destroy(true);
    this.room?.destroy();
    this.room = null;
    this.figures.clear();
    this.things.clear();
    this.balloons.clear();
    this.rockets.clear();
    this.handles.clear();
  }
}
