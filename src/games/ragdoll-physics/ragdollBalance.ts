/**
 * Ragdoll Physics — the dummies' toy muscles. A dummy that has been lying quietly gets back on its
 * feet and then keeps its balance. Anything stronger than those muscles makes it floppy again: a
 * hit, a hand, wind, a magnet, a rocket, three balloons, a bounce, or losing what it stands on.
 *
 * The muscles only nudge each part's speed towards a pose, a little every sub-step, so a standing
 * dummy gives when bumped instead of being nailed in place.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollBalance.test.ts
 */
import { BOOM } from './ragdollActions';
import { anchorPoint, type FigureEntity, type Owner, type Room, type RopeEntity, type SimEvent, type ThingEntity } from './ragdollEntities';
import { CATEGORY, FIGURE_BOTTOM, FIGURE_TOP, PART_NAMES, partAt, type PartName } from './ragdollFigure';
import { BELT, magnetPull } from './ragdollForces';
import { isDead } from './ragdollHealth';
import type { Grab } from './ragdollGrab';
import { groundAt, type Ground } from './ragdollGround';
import { clamp, length, rotate, sub, type MBody, type Vec } from './ragdollMatter';

export const BALANCE = {
  /** How long after a tumble, and how long lying quietly, before a dummy gets up. */
  downMs: 900,
  calmMs: 550,
  calmSpeed: 1.6,
  riseMs: 750,
  /** The time it takes a dummy that is already upright to find its balance. */
  settleInMs: 130,
  /** Extra time to rise for each unit it has to step to one side. */
  stepAsideMs: 6,
  /** How much longer a rise may take for a body still catching up with it. */
  lateMs: 700,
  /** Standing this long wipes the slate of failed tries. */
  steadyMs: 2000,
};

/** How strongly a part is drawn to its place, and how much of its speed the muscles take over. */
const GAIN = 0.22;
const BLEND = { weakest: 0.07, full: 0.16 };
const MOST_PULL = 7;
const MOST_TURN = 0.3;
/**
 * A part this far from where the muscles want it means something stronger is at work. Rising gets
 * far more leave than standing: something small often catches a leg for a moment on the way up.
 */
const SLIP = { rising: 75, up: 30 };
const TILT = { rising: 1.6, up: 0.75 };
/** Arms are left out: they swing, wave and get nudged without the dummy losing its balance. */
const CORE: readonly PartName[] = ['head', 'chest', 'hips', 'legUL', 'legLL', 'legUR', 'legLR'];
/** How fast something must be coming to knock a dummy over; light things must come faster. */
const TOPPLE = { speed: 3.6, least: 2.8, most: 5.5 };
const MAGNET_TOPPLES = 0.8;
const LIFTING_BALLOONS = 3;
/** The feet sit this far either side of the middle, and the ground may differ this much. */
const FEET = 7;
const STEEPEST = 11;
/** Ground that falls away by more than this has been lost. */
const DROP = 14;
const HALF_WIDE = 23;
/** How far ahead a walking dummy looks. */
const STRIDE = 12;
/**
 * A leap over whoever is in the way: how close they must be, how far it can carry, how fast it goes,
 * and how much higher than them.
 */
const LEAP = { from: 60, most: 420, speed: 4, over: 40 };
/** The soles rest this far into the ground, so that they stay touching it. */
const SINK = 0.6;
/** A chest higher than this above the ground is still in the air. */
const NEAR_GROUND = 100;
/** Where else to try getting up if the spot straight above is taken. */
const SHIFTS = [0, -18, 18, -36, 36, -56, 56, -78, 78];
/** A new dummy put down upright, soles this close to the ground and this slow, is simply stood there. */
const SET_DOWN = { gap: 7, speed: 3.5, level: 0.97 };
/** Anything lighter than this is simply pushed aside by a dummy getting up. */
const PUSHABLE = 1.5;
const TURN = Math.PI * 2;
const PROBE_EVERY_MS = 1000 / 60;
/** What gravity adds to a speed in one 1/240 s sub-step, in units per 1/60 s. */
const GRAVITY_STEP = 0.001 * (1000 / 240) * (1000 / 60);

export type Stance = 'down' | 'rising' | 'up';

/** A pose as the dummy's skeleton sees it: where the chest is, and how far each joint is bent. */
interface Pose {
  chest: Vec;
  turn: number;
  bend: number[];
}

interface Spot {
  x: number;
  y: number;
  a: number;
}

interface Muscles {
  stance: Stance;
  /** Just put in the room, with nothing having happened to it yet. */
  fresh: boolean;
  /** Time in this stance. */
  ms: number;
  /** How long this rise takes. */
  riseMs: number;
  calmMs: number;
  /** Tries that failed in a row: each makes the next wait longer. */
  falls: number;
  from: Pose;
  /** Where along the ground it stands. */
  x: number;
  /** The whole number of turns nearest to how it lay, which counts as upright. */
  upright: number;
  ground: Ground;
  /** The speed of a slide on ice. */
  slide: number;
  sinceProbeMs: number;
  /** How fast it is walking (0 stands still), and what its arms are doing. */
  walk: number;
  arms: Arms;
  /** In the air over someone: across at `speed`, `high` at the middle of its `forMs`. */
  leap: { ms: number; forMs: number; speed: number; high: number } | null;
}

/** Hanging, held up under something, or one of them out to the side in a punch. */
export type Arms = 'down' | 'up' | 'left' | 'right';

type Lab = Room & { readonly ropes: ReadonlyMap<number, RopeEntity>; readonly grabs: ReadonlyMap<number, Grab> };

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const ease = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const lazy = (): Muscles => ({
  stance: 'down',
  fresh: true,
  ms: 0,
  riseMs: BALANCE.riseMs,
  calmMs: 0,
  falls: 0,
  from: { chest: { x: 0, y: 0 }, turn: 0, bend: [] },
  x: 0,
  upright: 0,
  ground: { y: 0, thing: null },
  slide: 0,
  sinceProbeMs: 0,
  walk: 0,
  arms: 'down',
  leap: null,
});

/** Does a box overlap a convex outline? (Separating axes: the box's two and the outline's own.) */
function overlaps(box: Box, outline: readonly Vec[]): boolean {
  const xs = outline.map((v) => v.x);
  const ys = outline.map((v) => v.y);
  if (Math.max(...xs) <= box.left || Math.min(...xs) >= box.right) return false;
  if (Math.max(...ys) <= box.top || Math.min(...ys) >= box.bottom) return false;
  const corners = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ];
  return outline.every((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const along = (v: Vec): number => (v.x - a.x) * (b.y - a.y) - (v.y - a.y) * (b.x - a.x);
    const own = outline.map(along);
    const theirs = corners.map(along);
    return Math.max(...theirs) > Math.min(...own) && Math.min(...theirs) < Math.max(...own);
  });
}

/** Works out where every part goes for a pose, from the chest outwards along the joints. */
function layOut(figure: FigureEntity, pose: Pose): Record<PartName, Spot> {
  const spots = { chest: { x: pose.chest.x, y: pose.chest.y, a: pose.turn } } as Record<PartName, Spot>;
  figure.rig.joints.forEach((joint, i) => {
    const parent = spots[joint.spec.parent];
    const a = parent.a + pose.bend[i];
    const onParent = rotate(joint.onParent, parent.a);
    const onChild = rotate(joint.onChild, a);
    spots[joint.spec.child] = { x: parent.x + onParent.x - onChild.x, y: parent.y + onParent.y - onChild.y, a };
  });
  return spots;
}

/** How far down the lowest part of a laid-out pose reaches. */
function lowestOf(spots: Record<PartName, Spot>, size: number): number {
  let lowest = -Infinity;
  for (const name of PART_NAMES) {
    const { y, a } = spots[name];
    const { w, h, circle } = partAt(name, size);
    const reach = circle ? w / 2 : (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2;
    lowest = Math.max(lowest, y + reach);
  }
  return lowest;
}

const currentPose = (figure: FigureEntity): Pose => ({
  chest: { ...figure.rig.parts.chest.position },
  turn: figure.rig.parts.chest.angle,
  bend: figure.rig.joints.map((joint) => joint.child.angle - joint.parent.angle),
});

/** Standing about: a little breathing, and every few seconds a wave. */
function idleBend(figure: FigureEntity, ms: number): number[] {
  const clock = ms + figure.id * 1370;
  const breath = Math.sin(clock / 520);
  const every = 5200 + (figure.id % 4) * 900;
  const waving = (ms % every) - (every - 1500);
  const wave = waving > 0 ? Math.sin((Math.PI * waving) / 1500) : 0;
  const side = figure.id % 2 === 0 ? 'L' : 'R';
  const out = side === 'L' ? 1 : -1;
  return figure.rig.joints.map(({ spec: { child } }) => {
    if (child === 'head') return 0.035 * Math.sin(clock / 900) + out * 0.12 * wave;
    if (child === `armU${side}`) return out * (0.06 + 0.04 * breath + 2.4 * wave);
    if (child === `armL${side}`) return out * wave * (0.75 + 0.5 * Math.sin(ms / 85));
    if (child === 'armUL' || child === 'armUR') return (child === 'armUL' ? 1 : -1) * (0.06 + 0.04 * breath);
    return 0;
  });
}

/** Stepping along, holding something overhead or punching. */
function busyBend(figure: FigureEntity, ms: number, walking: boolean, arms: Arms): number[] {
  const stride = walking ? Math.sin(ms / 75) : 0;
  return figure.rig.joints.map(({ spec: { child } }) => {
    if (child === 'legUL') return 0.24 * stride;
    if (child === 'legUR') return -0.24 * stride;
    if (child === 'legLL') return 0.45 * Math.max(0, -stride);
    if (child === 'legLR') return -0.45 * Math.max(0, stride);
    if (child === 'armUL') return arms === 'up' ? 2.7 : arms === 'left' ? 1.6 : 0.25 + 0.3 * stride;
    if (child === 'armUR') return arms === 'up' ? -2.7 : arms === 'right' ? -1.6 : -0.25 + 0.3 * stride;
    return 0;
  });
}

export class Balance {
  /** Off, every dummy stays limp. */
  on = true;
  private readonly muscles = new Map<number, Muscles>();
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  stance(id: number): Stance {
    return this.muscles.get(id)?.stance ?? 'down';
  }

  /** On its feet, or on the way there. */
  isUp(id: number): boolean {
    return this.stance(id) !== 'down';
  }

  private of(id: number): Muscles {
    let muscles = this.muscles.get(id);
    if (!muscles) {
      muscles = lazy();
      this.muscles.set(id, muscles);
    }
    return muscles;
  }

  /** Goes floppy, and starts the wait for getting up again. */
  topple(id: number): void {
    const muscles = this.of(id);
    if (muscles.stance === 'rising') muscles.falls++;
    muscles.stance = 'down';
    muscles.walk = 0;
    muscles.arms = 'down';
    this.land(id, muscles);
    muscles.fresh = false;
    muscles.ms = 0;
    muscles.calmMs = 0;
  }

  /** What a dummy on its feet does with them, and with its arms. */
  act(id: number, walk: number, arms: Arms): void {
    const muscles = this.of(id);
    muscles.walk = walk;
    muscles.arms = arms;
  }

  /** Is there ground, and room, a step further that way? */
  canWalk(figure: FigureEntity, way: number): boolean {
    const { x, ground } = this.of(figure.id);
    const half = HALF_WIDE * figure.rig.size;
    const next = x + way * STRIDE;
    if (next < half || next > this.room.width - half) return false;
    const footing = this.footing(next, ground.y - DROP, figure.rig.size);
    return !!footing && Math.abs(footing.y - ground.y) <= STEEPEST && this.free(figure, next, footing);
  }

  isLeaping(id: number): boolean {
    return !!this.of(id).leap;
  }

  /**
   * Leaps over whoever is just ahead, to land short of `target`. False if nobody is in the way, or
   * there is nowhere to land.
   */
  leapOver(figure: FigureEntity, way: number, target: FigureEntity | ThingEntity, wide: number): boolean {
    const { x, ground } = this.of(figure.id);
    const half = HALF_WIDE * figure.rig.size + 2;
    const others = [...this.room.figures.values()]
      .filter((other) => other !== figure && other !== target)
      .map((other) => {
        const corners = other.rig.list.flatMap((body) => body.vertices);
        const xs = corners.map((v) => v.x);
        const ys = corners.map((v) => v.y);
        return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      })
      // Not those flying or standing well above or below.
      .filter((box) => box.bottom > ground.y - FIGURE_BOTTOM && box.top < ground.y);
    const blocks = (box: Box, from: number, to: number): boolean => box.right > Math.min(from, to) - half && box.left < Math.max(from, to) + half;
    const first = others.filter((box) => way * ((box.left + box.right) / 2 - x) > 0 && blocks(box, x, x + way * LEAP.from));
    if (first.length === 0) return false;
    const past = Math.max(...first.map((box) => way * ((way > 0 ? box.right : box.left) - x)));
    const goal = target.kind === 'thing' ? target.body.position.x : target.rig.parts.chest.position.x;
    const furthest = Math.min(LEAP.most, way * (goal - x) - half - wide);
    for (let far = STRIDE; far <= furthest; far += STRIDE) {
      const at = x + way * far;
      const footing = at > half && at < this.room.width - half ? this.footing(at, ground.y - DROP, figure.rig.size) : null;
      // An edge, or a thing it cannot jump, ends the search.
      if (!footing || Math.abs(footing.y - ground.y) > STEEPEST || !this.free(figure, at, footing, false)) return false;
      if (far <= past + half || others.some((box) => blocks(box, at, at))) continue;
      const over = others.filter((box) => blocks(box, x, at));
      // shortcut: in a room too low to clear them it brushes through; raise the ceiling to do better.
      const high = Math.min(ground.y - Math.min(...over.map((box) => box.top)) + LEAP.over, ground.y - (FIGURE_TOP + FIGURE_BOTTOM) * figure.rig.size - 4);
      const forMs = (Math.max(far, high) / LEAP.speed) * (1000 / 60);
      this.of(figure.id).leap = { ms: 0, forMs, speed: (way * far * 1000) / 60 / forMs, high: Math.max(0, high) };
      for (const body of figure.rig.list) body.collisionFilter.mask &= ~CATEGORY.figure;
      return true;
    }
    return false;
  }

  /** Solid to the other dummies again. */
  private land(id: number, muscles: Muscles): void {
    if (!muscles.leap) return;
    muscles.leap = null;
    for (const body of this.room.figures.get(id)?.rig.list ?? []) body.collisionFilter.mask |= CATEGORY.figure;
  }

  toppleAll(): void {
    for (const id of this.muscles.keys()) this.topple(id);
  }

  forget(id: number): void {
    this.muscles.delete(id);
  }

  clear(): void {
    this.muscles.clear();
  }

  /** Bounces, cannon shots and boom puffs always take a dummy off its feet. */
  heard(event: SimEvent): void {
    if ((event.type === 'bounce' || event.type === 'fired') && event.target?.kind === 'figure') {
      this.topple(event.target.id);
    } else if (event.type === 'boom') {
      for (const figure of this.room.figures.values()) {
        if (length(sub(figure.rig.parts.chest.position, event.at)) < BOOM.reach) this.topple(figure.id);
      }
    }
  }

  /** Something has just met a dummy, coming at `speed` of its own. */
  hit(figure: FigureEntity, by: Owner, speed: number): void {
    if (by.kind === 'room' || by.kind === 'balloon') return;
    // Dummies on their feet jostle each other without anyone falling.
    if (by.kind === 'figure' && this.isUp(by.id)) return;
    let mass: number;
    if (by.kind === 'figure') mass = by.mass;
    else if (by.body.isStatic) {
      // A moving arm of a spinner always knocks a dummy over; other still things do not.
      if (by.item === 'spinner') this.topple(figure.id);
      return;
    } else mass = by.body.mass;
    // It is weight against weight: the boss barely notices what would floor a plain dummy.
    mass /= figure.rig.size ** 2;
    const needed = clamp(TOPPLE.speed * (3 / mass) ** 0.25, TOPPLE.least, TOPPLE.most);
    if (speed >= needed) this.topple(figure.id);
  }

  /** Run before every sub-step of `dtMs`. */
  step(dtMs: number): void {
    if (!this.on) return;
    for (const figure of this.room.figures.values()) {
      if (isDead(figure)) continue;
      const muscles = this.of(figure.id);
      muscles.ms += dtMs;
      if (this.overpowered(figure)) {
        this.topple(figure.id);
      } else if (muscles.stance === 'down') {
        this.wait(figure, muscles, dtMs);
      } else {
        this.hold(figure, muscles, dtMs);
      }
    }
  }

  private overpowered(figure: FigureEntity): boolean {
    if (this.room.gravity < 0.05) return true;
    for (const grab of this.room.grabs.values()) if (grab.entity === figure) return true;
    if (this.room.rockets.some((rocket) => rocket.owner === figure && rocket.fuseMs <= 0)) return true;
    const chest = figure.rig.parts.chest.position;
    for (const thing of this.room.things.values()) {
      if (thing.item === 'magnet' && thing.on && magnetPull(length(sub(thing.body.position, chest))) >= MAGNET_TOPPLES) {
        return true;
      }
    }
    let balloons = 0;
    for (const balloon of this.room.balloons.values()) {
      if (balloon.rope.b.body && figure.rig.list.includes(balloon.rope.b.body)) balloons++;
    }
    return balloons >= LIFTING_BALLOONS * figure.rig.size ** 2;
  }

  /** How fast the thing underfoot is carrying whatever is on it. */
  private carried(ground: Ground, slide: number): Vec {
    const thing = ground.thing;
    if (!thing) return { x: 0, y: 0 };
    if (thing.item === 'conveyor') {
      return { x: BELT.speed * thing.dir * Math.cos(thing.angle), y: BELT.speed * thing.dir * Math.sin(thing.angle) };
    }
    if (thing.item === 'ice') return { x: slide, y: slide * Math.tan(thing.angle) };
    return thing.body.isStatic ? { x: 0, y: 0 } : this.room.M.Body.getVelocity(thing.body);
  }

  /** Ground that both feet can share, or null at an edge or on a slope too steep. */
  private footing(x: number, from: number, size: number): Ground | null {
    const left = groundAt(this.room, x - FEET * size, from);
    const right = groundAt(this.room, x + FEET * size, from);
    if (Math.abs(left.y - right.y) > STEEPEST) return null;
    return left.y <= right.y ? left : right;
  }

  /** Is there room to stand there? */
  private free(figure: FigureEntity, x: number, ground: Ground, ofFigures = true): boolean {
    const { size } = figure.rig;
    const half = HALF_WIDE * size;
    const box: Box = {
      left: x - half + 1,
      right: x + half - 1,
      top: ground.y - (FIGURE_TOP + FIGURE_BOTTOM) * size - 2,
      bottom: ground.y - 6,
    };
    if (box.top < 0) return false;
    for (const thing of this.room.things.values()) {
      // Portals and tornadoes are to walk into.
      if (thing.body.collisionFilter.mask === 0) continue;
      if (thing === ground.thing || (!thing.body.isStatic && thing.body.mass < PUSHABLE * size ** 2)) continue;
      if (overlaps(box, thing.body.vertices)) return false;
    }
    if (!ofFigures) return true;
    for (const other of this.room.figures.values()) {
      if (other === figure || !this.isUp(other.id) || this.isLeaping(other.id)) continue;
      // Where the other one stands, rather than where its waving arm happens to be.
      const theirs = this.of(other.id);
      if (Math.abs(theirs.x - x) < HALF_WIDE * (size + other.rig.size) && Math.abs(theirs.ground.y - ground.y) < FIGURE_BOTTOM) return false;
    }
    return true;
  }

  private tiedTight(figure: FigureEntity): boolean {
    const mine = (body: MBody | null): boolean => !!body && figure.rig.list.includes(body);
    for (const rope of this.room.ropes.values()) {
      if (rope.string || (!mine(rope.a.body) && !mine(rope.b.body))) continue;
      if (length(sub(anchorPoint(rope.a), anchorPoint(rope.b))) > rope.length - 2) return true;
    }
    return false;
  }

  /** Lying down: once all has been quiet for a moment, finds somewhere to get up. */
  private wait(figure: FigureEntity, muscles: Muscles, dtMs: number): void {
    muscles.sinceProbeMs += dtMs;
    if (muscles.sinceProbeMs < PROBE_EVERY_MS) return;
    const passed = muscles.sinceProbeMs;
    muscles.sinceProbeMs = 0;

    const chest = figure.rig.parts.chest;
    const from = chest.position.y - 4;
    const ground = groundAt(this.room, chest.position.x, from);
    if (muscles.fresh && this.setDown(figure, muscles, from)) return;
    // Quiet means quiet compared with what it lies on, so a dummy can get up on a moving belt.
    const drift = this.carried(ground, 0);
    const calm = figure.rig.list.every((body) => length(sub(this.room.M.Body.getVelocity(body), drift)) < BALANCE.calmSpeed);
    muscles.calmMs = calm ? muscles.calmMs + passed : 0;

    const { size } = figure.rig;
    const patience = BALANCE.downMs * (1 + Math.min(muscles.falls, 4) * 0.7);
    if (muscles.ms < patience || muscles.calmMs < BALANCE.calmMs || this.tiedTight(figure)) return;
    for (const shift of SHIFTS) {
      const x = clamp(chest.position.x + shift * size, HALF_WIDE * size, this.room.width - HALF_WIDE * size);
      const footing = this.footing(x, from, size);
      if (!footing || footing.y - chest.position.y > NEAR_GROUND * size || !this.free(figure, x, footing)) continue;
      this.rise(figure, muscles, x, footing, BALANCE.riseMs + Math.abs(x - chest.position.x) * BALANCE.stepAsideMs);
      return;
    }
    // Nowhere to stand just now: look again after another quiet spell.
    muscles.calmMs = 0;
  }

  /** Stands a new dummy that has been put down on its feet, with no tumble first. */
  private setDown(figure: FigureEntity, muscles: Muscles, from: number): boolean {
    const chest = figure.rig.parts.chest;
    if (Math.cos(chest.angle) < SET_DOWN.level) return false;
    if (figure.rig.list.some((body) => length(this.room.M.Body.getVelocity(body)) > SET_DOWN.speed)) {
      // It has picked up speed: whatever happens now is a fall.
      muscles.fresh = false;
      return false;
    }
    const footing = this.footing(chest.position.x, from, figure.rig.size);
    if (!footing || Math.abs(footing.y - chest.position.y - FIGURE_BOTTOM * figure.rig.size) > SET_DOWN.gap) return false;
    if (!this.free(figure, chest.position.x, footing) || this.tiedTight(figure)) return false;
    this.rise(figure, muscles, chest.position.x, footing, BALANCE.settleInMs);
    return true;
  }

  private rise(figure: FigureEntity, muscles: Muscles, x: number, ground: Ground, riseMs = BALANCE.riseMs): void {
    const chest = figure.rig.parts.chest;
    muscles.stance = 'rising';
    muscles.fresh = false;
    muscles.ms = 0;
    muscles.riseMs = riseMs;
    muscles.from = currentPose(figure);
    muscles.upright = Math.round(chest.angle / TURN) * TURN;
    muscles.x = x;
    muscles.ground = ground;
    muscles.slide = ground.thing?.item === 'ice' ? this.room.M.Body.getVelocity(chest).x : 0;
  }

  /** Rising or standing: follows the ground, then pulls every part towards the pose. */
  private hold(figure: FigureEntity, muscles: Muscles, dtMs: number): void {
    muscles.sinceProbeMs += dtMs;
    if (muscles.sinceProbeMs >= PROBE_EVERY_MS) {
      muscles.sinceProbeMs = 0;
      const ground = this.footing(muscles.x, muscles.ground.y - DROP, figure.rig.size);
      if (!ground || ground.y > muscles.ground.y + DROP) {
        this.topple(figure.id);
        return;
      }
      muscles.ground = ground;
    }

    const chest = figure.rig.parts.chest;
    const underfoot = muscles.ground.thing;
    if (underfoot?.item === 'ice') {
      // No grip: a push carries it along, and a tilted slab takes it downhill.
      const downhill = GRAVITY_STEP * this.room.gravity * Math.sin(underfoot.angle) * Math.cos(underfoot.angle);
      muscles.slide = (muscles.slide + (this.room.M.Body.getVelocity(chest).x - muscles.slide) * 0.02) * 0.9995 + downhill;
    } else muscles.slide = 0;
    const carried = this.carried(muscles.ground, muscles.slide);
    const { leap } = muscles;
    let height = 0;
    if (leap) {
      leap.ms += dtMs;
      const part = (Math.PI * leap.ms) / leap.forMs;
      height = leap.high * Math.max(0, Math.sin(part));
      carried.x += leap.speed;
      carried.y -= (leap.high * Math.cos(part) * Math.PI * 1000) / 60 / leap.forMs;
      if (leap.ms >= leap.forMs) this.land(figure.id, muscles);
    } else if (muscles.stance === 'up') carried.x += muscles.walk;
    const { size } = figure.rig;
    // It goes where the ground takes it, and gives a little to whatever leans on it.
    const wanted = muscles.x + (carried.x * dtMs * 60) / 1000 + (chest.position.x - muscles.x) * 0.004;
    muscles.x = clamp(wanted, HALF_WIDE * size, this.room.width - HALF_WIDE * size);
    if (muscles.x !== wanted) muscles.slide *= -0.3;

    const rising = muscles.stance === 'rising';
    const part = rising ? ease(Math.min(1, muscles.ms / muscles.riseMs)) : 1;
    const { from } = muscles;
    const busy = !!leap || muscles.walk !== 0 || muscles.arms !== 'down';
    const pose = busy ? busyBend(figure, muscles.ms, !!leap || muscles.walk !== 0, muscles.arms) : idleBend(figure, muscles.ms);
    const bend = rising ? from.bend.map((angle) => mix(angle, 0, part)) : pose;
    const stand = muscles.ground.y - FIGURE_BOTTOM * size + SINK - height;
    const spots = layOut(figure, {
      chest: { x: rising ? mix(from.chest.x, muscles.x, part) : muscles.x, y: rising ? mix(from.chest.y, stand, part) : stand },
      turn: rising ? mix(from.turn, muscles.upright, part) : muscles.upright,
      bend,
    });
    // Nothing in the pose may reach below the ground.
    const under = Math.max(0, lowestOf(spots, size) + height - muscles.ground.y - SINK);

    const tilted = Math.abs(chest.angle - spots.chest.a);
    // How far the worst of the body is from where the muscles want it.
    const astray = Math.max(
      ...CORE.map((name) => {
        const { position } = figure.rig.parts[name];
        return Math.hypot(position.x - spots[name].x, position.y - spots[name].y + under);
      }),
    );
    if (tilted > TILT[rising ? 'rising' : 'up'] || astray > SLIP[rising ? 'rising' : 'up'] * size) {
      this.topple(figure.id);
      return;
    }

    const blend = rising ? mix(BLEND.weakest, BLEND.full, part) : BLEND.full;
    for (const name of PART_NAMES) {
      const spot = spots[name];
      this.drive(figure.rig.parts[name], { x: spot.x, y: spot.y - under, a: spot.a }, carried, blend);
    }

    if (rising && muscles.ms >= muscles.riseMs) {
      // It is only standing once the body has caught up well enough to be held to standing's limits.
      if (tilted <= TILT.up && astray <= SLIP.up * size) {
        muscles.stance = 'up';
        muscles.ms = 0;
      } else if (muscles.ms >= muscles.riseMs + BALANCE.lateMs) this.topple(figure.id);
    } else if (!rising && muscles.ms >= BALANCE.steadyMs) muscles.falls = 0;
  }

  private drive(body: MBody, spot: Spot, carried: Vec, blend: number): void {
    const { Body } = this.room.M;
    const speed = Body.getVelocity(body);
    const x = carried.x + clamp((spot.x - body.position.x) * GAIN, -MOST_PULL, MOST_PULL);
    const y = carried.y + clamp((spot.y - body.position.y) * GAIN, -MOST_PULL, MOST_PULL);
    Body.setVelocity(body, {
      x: speed.x + (x - speed.x) * blend,
      // The muscles also hold up the dummy's own weight.
      y: speed.y + (y - speed.y) * blend - GRAVITY_STEP * this.room.gravity,
    });
    const spin = Body.getAngularVelocity(body);
    const turn = clamp((spot.a - body.angle) * GAIN, -MOST_TURN, MOST_TURN);
    Body.setAngularVelocity(body, spin + (turn - spin) * blend);
  }
}
