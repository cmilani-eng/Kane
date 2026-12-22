/**
 * Ragdoll Physics — the room and everything in it, run by its own Matter engine in fixed 1/240 s
 * sub-steps (four to a 60 Hz frame): small enough that nothing tunnels through the floor, and
 * slow motion is just fewer of them. It reports what happened as events and `observe()`; points,
 * sounds and pictures are other modules' business.
 *
 * Called by: RagdollPhysicsScene.ts, ragdollView.ts (reads), ragdollControls.ts
 * Tested by: ragdollWorld.test.ts, ragdollGadgets.test.ts
 */
import { boom, fireCannon } from './ragdollActions';
import { Balance } from './ragdollBalance';
import { Characters } from './ragdollCharacters';
import { Contacts } from './ragdollContacts';
import {
  CAPS,
  anchorPoint,
  bodiesOf,
  centreOf,
  velocityOf,
  type Anchor,
  type BalloonEntity,
  type CapKind,
  type Entity,
  type FigureEntity,
  type FigureView,
  type Observation,
  type Owner,
  type Rocket,
  type Room,
  type RoomSide,
  type RopeEntity,
  type SimEvent,
  type SolidEntity,
  type Surface,
  type ThingEntity,
} from './ragdollEntities';
import { Eruption } from './ragdollEruption';
import { Storm } from './ragdollStorm';
import { SECTIONS, fullHealth, roleOf, sizeOf } from './ragdollDummies';
import { CATEGORY, FIGURE_BOTTOM, FIGURE_TOP, buildFigure, tendJoints } from './ragdollFigure';
import { ROCKET, applyFields } from './ragdollForces';
import { fling, follow, newGrab, steer, type Grab } from './ragdollGrab';
import { groundAt } from './ragdollGround';
import { CRUMPLE_MS, HEALTH, crumple, damageFrom, harm, isDead } from './ragdollHealth';
import { pickAt, type Pick } from './ragdollPick';
import { Tsunami } from './ragdollTsunami';
import {
  add,
  clamp,
  length,
  limit,
  rotate,
  scale,
  sub,
  toLocal,
  toWorld,
  type MatterLib,
  type MBody,
  type MEngine,
  type MPair,
  type Vec,
} from './ragdollMatter';
import { SEESAW_TALL, THING_SPECS, bodyAngle, buildThing, isGadget, snapAngle, type ThingId } from './ragdollThings';

export const STEP_MS = 1000 / 240;
/** Nothing may move faster than this, so nothing can pass through a wall in one sub-step. */
const TOP_SPEED = 28;
const TOP_SPIN = 0.42;
const WALL = 260;
const BALLOON_RADIUS = 18;
const BALLOON_STRING = 54;
/** How long a wrecking ball's chain may be, and the least; the hook goes no higher than `hook`. */
const CHAIN = { longest: 230, shortest: 90, hook: 8 };
/** A domino put down this close above something is set straight onto it. */
const SET_DOWN_REACH = 90;
/** How near its middle a portal takes things in, and how far off they must get before it does so again. */
const PORTAL = { reach: 42, clear: 80 };
/** Squared speeds under which a dummy resting on something is helped to a stop. */
const SETTLE = { below: 5, still: 0.4 };

export type { Pick } from './ragdollPick';

export type TapResult = 'fired' | 'magnet-on' | 'magnet-off' | 'reversed' | 'turned' | 'none';

export class RagdollWorld implements Room {
  readonly M: MatterLib;
  readonly engine: MEngine;
  width: number;
  height: number;
  gravity = 1;
  /** Simulated time in milliseconds; it stands still while paused. */
  time = 0;

  readonly figures = new Map<number, FigureEntity>();
  readonly things = new Map<number, ThingEntity>();
  readonly balloons = new Map<number, BalloonEntity>();
  readonly ropes = new Map<number, RopeEntity>();
  rockets: Rocket[] = [];
  readonly grabs = new Map<number, Grab>();

  private nextId = 1;
  private readonly owners = new Map<number, Owner>();
  private walls: MBody[] = [];
  private events: SimEvent[] = [];
  /** The dummies' muscles: who is standing, getting up or lying down. */
  readonly balance: Balance = new Balance(this);
  /** The wave, if there is one. */
  readonly tsunami: Tsunami = new Tsunami(this);
  readonly eruption: Eruption = new Eruption(this);
  readonly hurricane: Storm = new Storm(this, 'hurricane');
  readonly hole: Storm = new Storm(this, 'hole');
  /** What the characters are up to. */
  private readonly characters: Characters = new Characters(this);
  private readonly contacts = new Contacts(this, (figure, by, speed, closing) => this.struck(figure, by, speed, closing));
  private readonly inWind = new Set<number>();
  /** What has just come out of a portal, and which one. */
  private readonly warped = new Map<number, ThingEntity>();
  private readonly onCollision: (event: { pairs: MPair[] }) => void;

  constructor(M: MatterLib, width: number, height: number) {
    this.M = M;
    this.width = width;
    this.height = height;
    this.engine = M.Engine.create({ positionIterations: 12, velocityIterations: 8, constraintIterations: 5 });
    this.onCollision = (event) => this.contacts.collided(event.pairs, this.time);
    M.Events.on(this.engine, 'collisionStart', this.onCollision);
    this.buildWalls();
  }

  destroy(): void {
    this.clear();
    this.M.Events.off(this.engine, 'collisionStart', this.onCollision);
    this.M.Composite.clear(this.engine.world, false);
    this.M.Engine.clear(this.engine);
  }

  // ---------------------------------------------------------------- the room

  private buildWalls(): void {
    for (const wall of this.walls) {
      this.M.Composite.remove(this.engine.world, wall);
      this.owners.delete(wall.id);
    }
    const { width: w, height: h } = this;
    const options = { isStatic: true, collisionFilter: { category: CATEGORY.room, mask: 0xffff, group: 0 } };
    const sides: [RoomSide, number, number, number, number][] = [
      ['floor', w / 2, h + WALL / 2, w + WALL * 2, WALL],
      ['ceiling', w / 2, -WALL / 2, w + WALL * 2, WALL],
      ['wall', -WALL / 2, h / 2, WALL, h],
      ['wall', w + WALL / 2, h / 2, WALL, h],
    ];
    this.walls = sides.map(([side, x, y, bw, bh]) => {
      const body = this.M.Bodies.rectangle(x, y, bw, bh, { ...options, collisionFilter: { ...options.collisionFilter } });
      body.friction = 0.7;
      this.owners.set(body.id, { kind: 'room', side });
      return body;
    });
    this.M.Composite.add(this.engine.world, this.walls);
  }

  /** The screen changed shape: the floor moves, and everything keeps its height above it. */
  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    const dy = height - this.height;
    const dx = (width - this.width) / 2;
    this.width = width;
    this.height = height;
    this.buildWalls();
    this.balance.toppleAll();
    for (const entity of [...this.figures.values(), ...this.things.values(), ...this.balloons.values()]) {
      // A balloon tied to a dummy has already come along with it (see `translate`): moving it again would yank its string.
      if (entity.kind === 'balloon' && this.owners.get(entity.rope.b.body?.id ?? -1)?.kind === 'figure') continue;
      const bounds = this.boundsOf(entity);
      const left = bounds.min.x + dx;
      const right = bounds.max.x + dx;
      const top = bounds.min.y + dy;
      let shiftX = dx;
      if (left < 2) shiftX += 2 - left;
      else if (right > width - 2) shiftX -= right - (width - 2);
      this.translate(entity, { x: shiftX, y: dy + Math.max(0, 2 - top) });
    }
    for (const rope of this.ropes.values()) {
      for (const [end, pinned] of [
        [rope.a, rope.pin.pointA],
        [rope.b, rope.pin.pointB],
      ] as const) {
        if (end.body) continue;
        end.at = { x: clamp(end.at.x + dx, 2, width - 2), y: clamp(end.at.y + dy, 2, height - 2) };
        // A hook in the room is also where the pin pulls: keep them together, or the rope tugs at the old place.
        pinned.x = end.at.x;
        pinned.y = end.at.y;
      }
    }
  }

  setGravity(gravity: number): void {
    this.gravity = gravity;
    this.engine.gravity.y = gravity;
  }

  /** Something has met a dummy: it may knock it over, and it may wear it down. */
  private struck(figure: FigureEntity, by: Owner, theirSpeed: number, closing: number): void {
    this.balance.hit(figure, by, theirSpeed);
    // Nothing harms a dummy while it is in your hand.
    if (this.isHeld(figure) || this.time < figure.sparedUntil) return;
    // Nor does being bumped by one that a tsunami, an eruption or a storm has flung: those cost each of them a set share, no more.
    if (by.kind === 'figure' && this.time < by.sparedUntil) return;
    this.wear(figure, damageFrom(by, closing));
  }

  /** Takes all of `damage` from a dummy, even in the middle of another tumble. */
  hurt(figure: FigureEntity, damage: number): void {
    figure.hurtAt = -HEALTH.againMs;
    this.wear(figure, damage);
  }

  /** Takes a knock from a dummy, and sees to it if that was the end. */
  private wear(figure: FigureEntity, damage: number): void {
    if (!harm(figure, damage, this.time)) return;
    this.balance.topple(figure.id);
    crumple(this.M, figure);
    this.emit({ type: 'died', at: { ...figure.rig.parts.chest.position }, id: figure.id });
  }

  /** Whether something is in the player's hand. */
  isHeld(entity: SolidEntity): boolean {
    for (const grab of this.grabs.values()) if (grab.entity === entity) return true;
    return false;
  }

  /** A tsunami, an eruption or a storm has caught a dummy: it goes floppy and loses this share of what it had when new. */
  soak(figure: FigureEntity, share: number, spareMs: number): void {
    this.balance.topple(figure.id);
    figure.sparedUntil = Math.max(figure.sparedUntil, this.time + spareMs);
    this.hurt(figure, figure.full * share);
  }

  /** Whether dummies get back on their feet by themselves. Turned off, they all go limp. */
  get standing(): boolean {
    return this.balance.on;
  }

  setStanding(on: boolean): void {
    if (!on) this.balance.toppleAll();
    this.balance.on = on;
  }

  owner(body: MBody): Owner | undefined {
    return this.owners.get(body.id);
  }

  emit(event: SimEvent): void {
    this.events.push(event);
    this.balance.heard(event);
  }

  /** Everything that has happened since the last call. */
  drain(): SimEvent[] {
    const all = [...this.events, ...this.contacts.takeKnocks()];
    this.events = [];
    return all;
  }

  // ---------------------------------------------------------------- adding

  count(kind: CapKind): number {
    if (kind === 'figure') return this.figures.size;
    if (kind === 'balloon') return this.balloons.size;
    if (kind === 'rocket') return this.rockets.length;
    if (kind === 'rope') return [...this.ropes.values()].filter((r) => !r.string && !r.chain).length;
    let total = 0;
    for (const thing of this.things.values()) if (isGadget(thing.item) === (kind === 'gadget')) total++;
    return total;
  }

  full(kind: CapKind): boolean {
    return this.count(kind) >= CAPS[kind];
  }

  /** Where the middle of a new thing of this size can go without starting inside a wall. */
  private fit(at: Vec, left: number, right: number, top: number, bottom: number): Vec {
    return {
      x: clamp(at.x, left + 1, Math.max(left + 1, this.width - right - 1)),
      y: clamp(at.y, top + 1, Math.max(top + 1, this.height - bottom - 1)),
    };
  }

  addFigure(x: number, y: number, skin = 0): FigureEntity | null {
    if (this.full('figure')) return null;
    const role = roleOf(skin);
    // In a low room (a phone on its side) even the boss has to be able to stand up.
    const size = Math.max(1, Math.min(sizeOf(skin), (this.height - 16) / (FIGURE_TOP + FIGURE_BOTTOM)));
    const at = this.fit({ x, y }, 22 * size, 22 * size, 44 * size, 78 * size);
    const rig = buildFigure(this.M, at.x, at.y, size);
    // Heroes walk past bystanders to get to where they are needed, so dummies do not collide with them.
    const passes = SECTIONS.heroes.includes(skin) && role !== 'clown' && role !== 'footballer' && role !== 'dj';
    if (passes) for (const body of rig.list) body.collisionFilter.mask &= ~CATEGORY.figure;
    const mass = rig.list.reduce((sum, body) => sum + body.mass, 0);
    const figure: FigureEntity = {
      kind: 'figure',
      id: this.nextId++,
      skin,
      rig,
      mass,
      health: fullHealth(role),
      full: fullHealth(role),
      passes,
      swallowed: 0,
      hurtAt: -HEALTH.againMs,
      blow: 0,
      sparedUntil: 0,
      chillMs: 0,
    };
    this.figures.set(figure.id, figure);
    for (const body of rig.list) this.owners.set(body.id, figure);
    this.M.Composite.add(this.engine.world, [...rig.list, ...rig.joints.map((j) => j.pin)]);
    return figure;
  }

  addThing(item: ThingId, x: number, y: number, angle = THING_SPECS[item].angle): ThingEntity | null {
    if (this.full(isGadget(item) ? 'gadget' : 'loose')) return null;
    const spec = THING_SPECS[item];
    let at = this.fit({ x, y }, spec.w / 2, spec.w / 2, spec.h / 2, spec.h / 2);
    if (item === 'domino' || item === 'mat' || item === 'tornado') at = this.onEnd(at, spec.h);
    if (item === 'seesaw') at = this.onEnd(at, SEESAW_TALL * 2);
    // A wrecking ball needs room above it for a chain.
    if (item === 'wrecker') at = { x: at.x, y: Math.max(at.y, CHAIN.hook + CHAIN.shortest) };
    const body = buildThing(this.M, item, at.x, at.y, angle);
    const thing: ThingEntity = {
      kind: 'thing',
      id: this.nextId++,
      item,
      body,
      angle,
      on: true,
      // A belt starts by carrying things towards the middle of the room.
      dir: at.x > this.width / 2 ? -1 : 1,
      rest: 0,
      pulse: 0,
      age: 0,
    };
    // A cannon put down on the right-hand side points left.
    if (item === 'cannon' && at.x > this.width / 2) thing.angle = -Math.PI - angle;
    this.things.set(thing.id, thing);
    this.owners.set(body.id, thing);
    this.M.Composite.add(this.engine.world, body);
    // A rocket put down on its own lights itself.
    if (item === 'firework') this.addRocket(thing, body, body.position);
    if (item === 'wrecker') this.hang(body);
    // A seesaw turns on a pin through its middle: a chain of no length.
    if (item === 'seesaw') this.makeRope({ body, at: { x: 0, y: 0 } }, { body: null, at: { ...body.position } }, 0, false).chain = true;
    return thing;
  }

  /** Where to put something that should stand on end: on the surface just below, if there is one. */
  private onEnd(at: Vec, tall: number): Vec {
    const ground = groundAt(this, at.x, at.y);
    const drop = ground.y - tall / 2 - at.y;
    return drop > SET_DOWN_REACH ? at : { x: at.x, y: ground.y - tall / 2 - 0.2 };
  }

  /** Hangs a ball on a chain from a hook straight above it. */
  private hang(body: MBody): void {
    const hook = { x: body.position.x, y: Math.max(CHAIN.hook, body.position.y - CHAIN.longest) };
    const chain = this.makeRope({ body, at: { x: 0, y: 0 } }, { body: null, at: hook }, body.position.y - hook.y, false);
    chain.chain = true;
  }

  addFoam(at: Vec, velocity: Vec): ThingEntity | null {
    const thing = this.addThing('foam', at.x, at.y);
    if (thing) this.M.Body.setVelocity(thing.body, velocity);
    return thing;
  }

  /** A balloon on a string tied at `anchor`, floating above the spot. */
  addBalloon(anchor: Anchor, color = 0): BalloonEntity | null {
    if (this.full('balloon') || !anchor.body) return null;
    const tie = anchorPoint(anchor);
    const sway = ((this.nextId % 5) - 2) * 7;
    const at = this.fit({ x: tie.x + sway, y: tie.y - BALLOON_STRING }, BALLOON_RADIUS, BALLOON_RADIUS, BALLOON_RADIUS, 4);
    const body = this.M.Bodies.circle(
      at.x,
      at.y,
      BALLOON_RADIUS,
      {
        density: 0.00018,
        frictionAir: 0.035,
        restitution: 0.35,
        friction: 0.1,
        collisionFilter: { category: CATEGORY.balloon, mask: CATEGORY.room | CATEGORY.balloon | CATEGORY.gadget, group: 0 },
      },
      18,
    );
    this.M.Composite.add(this.engine.world, body);
    const rope = this.makeRope({ body, at: { x: 0, y: BALLOON_RADIUS } }, anchor, BALLOON_STRING - BALLOON_RADIUS, true);
    const balloon: BalloonEntity = { kind: 'balloon', id: this.nextId++, body, rope, color };
    this.balloons.set(balloon.id, balloon);
    this.owners.set(body.id, balloon);
    return balloon;
  }

  private makeRope(a: Anchor, b: Anchor, size: number, string: boolean): RopeEntity {
    // Matter turns an anchor with its body from the angle it had when the pin was made.
    const point = (end: Anchor): Vec => (end.body ? rotate(end.at, end.body.angle) : { ...end.at });
    const pin = this.M.Constraint.create({
      bodyA: a.body,
      pointA: point(a),
      bodyB: b.body,
      pointB: point(b),
      length: size,
      stiffness: 1,
      render: { visible: false },
    });
    const rope: RopeEntity = { kind: 'rope', id: this.nextId++, a, b, length: size, pin, string };
    this.ropes.set(rope.id, rope);
    this.M.Composite.add(this.engine.world, pin);
    return rope;
  }

  /** Ties two spots together. At least one end must be something that can move. */
  addRope(a: Anchor, b: Anchor): RopeEntity | null {
    if (this.full('rope')) return null;
    const moves = (end: Anchor): boolean => !!end.body && !end.body.isStatic;
    if (!moves(a) && !moves(b)) return null;
    if (a.body && b.body && this.owners.get(a.body.id) === this.owners.get(b.body.id)) return null;
    const apart = length(sub(anchorPoint(a), anchorPoint(b)));
    return this.makeRope(a, b, clamp(apart, 24, 420), false);
  }

  addRocket(owner: FigureEntity | ThingEntity, body: MBody, at: Vec): Rocket | null {
    if (this.full('rocket') || this.rockets.some((r) => r.body === body)) return null;
    const rocket: Rocket = {
      id: this.nextId++,
      owner,
      body,
      at: toLocal(body, at),
      // "Up" as the part sees it now; a loose rocket goes along its own length.
      aim: owner.kind === 'figure' ? rotate({ x: 0, y: -1 }, -body.angle) : { x: 0, y: -1 },
      fuseMs: ROCKET.fuseMs,
      burnMs: ROCKET.burnMs,
    };
    this.rockets.push(rocket);
    return rocket;
  }

  fire(cannon: ThingEntity): boolean {
    return fireCannon(this, cannon);
  }

  boom(at: Vec): void {
    boom(this, at);
  }

  // ---------------------------------------------------------------- changing and removing

  /** What tapping a gadget does. */
  tapThing(thing: ThingEntity): TapResult {
    if (thing.item === 'cannon') return this.fire(thing) ? 'fired' : 'none';
    if (thing.item === 'magnet') {
      thing.on = !thing.on;
      return thing.on ? 'magnet-on' : 'magnet-off';
    }
    if (thing.item === 'conveyor' || thing.item === 'spinner') {
      thing.dir = thing.dir === 1 ? -1 : 1;
      return 'reversed';
    }
    if (thing.item === 'fan') {
      this.turnThing(thing, thing.angle + Math.PI / 4);
      return 'turned';
    }
    return 'none';
  }

  turnThing(thing: ThingEntity, angle: number): void {
    const next = snapAngle(angle);
    thing.angle = next;
    const turn = bodyAngle(thing.item, next);
    if (thing.body.angle !== turn) this.M.Body.setAngle(thing.body, turn, false);
  }

  /** Slides a gadget to a new place. */
  moveThing(thing: ThingEntity, to: Vec): void {
    const { min, max } = thing.body.bounds;
    const halfW = (max.x - min.x) / 2;
    const halfH = (max.y - min.y) / 2;
    this.M.Body.setPosition(thing.body, this.fit(to, halfW, halfW, halfH, halfH), false);
  }

  remove(entity: Entity): void {
    if (entity.kind === 'rope') {
      if (!this.ropes.delete(entity.id)) return;
      this.M.Composite.remove(this.engine.world, entity.pin);
      if (entity.string) {
        for (const balloon of this.balloons.values()) if (balloon.rope === entity) this.remove(balloon);
      }
      return;
    }
    if (entity.kind === 'figure') {
      if (!this.figures.delete(entity.id)) return;
      for (const joint of entity.rig.joints) this.M.Composite.remove(this.engine.world, joint.pin);
    } else if (entity.kind === 'thing') {
      if (!this.things.delete(entity.id)) return;
    } else if (!this.balloons.delete(entity.id)) {
      return;
    }
    const bodies = new Set<MBody>(bodiesOf(entity));
    for (const body of bodies) {
      this.M.Composite.remove(this.engine.world, body);
      this.owners.delete(body.id);
    }
    // Whatever was tied to it goes too, balloons and all.
    for (const rope of [...this.ropes.values()]) {
      if ((rope.a.body && bodies.has(rope.a.body)) || (rope.b.body && bodies.has(rope.b.body))) this.remove(rope);
    }
    this.rockets = this.rockets.filter((rocket) => rocket.owner !== entity);
    for (const [pointer, grab] of this.grabs) if (grab.entity === entity) this.grabs.delete(pointer);
    this.contacts.forget(entity.id);
    this.balance.forget(entity.id);
    this.characters.forget(entity.id);
    this.inWind.delete(entity.id);
    this.warped.delete(entity.id);
  }

  pop(balloon: BalloonEntity): void {
    this.emit({ type: 'pop', at: { ...balloon.body.position }, color: balloon.color });
    this.remove(balloon);
  }

  clear(): void {
    for (const entity of [...this.figures.values(), ...this.things.values(), ...this.balloons.values()]) this.remove(entity);
    for (const rope of [...this.ropes.values()]) this.remove(rope);
    this.rockets = [];
    this.grabs.clear();
    this.events = [];
    this.contacts.clear();
    this.balance.clear();
    this.characters.clear();
    this.tsunami.clear();
    this.eruption.clear();
    this.hurricane.clear();
    this.hole.clear();
  }

  // ---------------------------------------------------------------- picking and holding

  /** What is under a pointer, allowing `reach` of slack for a finger. */
  pick(point: Vec, reach: number): Pick | null {
    return pickAt(this, point, reach);
  }

  grab(pointer: number, entity: SolidEntity, body: MBody, point: Vec, ms: number): void {
    if (body.isStatic) return;
    if (entity.kind === 'figure') this.balance.topple(entity.id);
    this.grabs.set(pointer, newGrab(entity, body, toLocal(body, point), point, ms));
  }

  /** `frozen` is for while paused: the thing is carried to the pointer instead of being steered. */
  dragTo(pointer: number, point: Vec, ms: number, frozen: boolean): void {
    const grab = this.grabs.get(pointer);
    if (!grab) return;
    const target = { x: clamp(point.x, 4, this.width - 4), y: clamp(point.y, 4, this.height - 4) };
    follow(grab, target, ms);
    // A seesaw is pinned where it stands.
    if (!frozen || (grab.entity.kind === 'thing' && grab.entity.item === 'seesaw')) return;
    this.translate(grab.entity, this.within(grab.entity, sub(target, toWorld(grab.body, grab.at))));
    for (const body of bodiesOf(grab.entity)) this.stop(body);
  }

  /** As much of the move `by` as keeps something inside the room. */
  private within(entity: SolidEntity, by: Vec): Vec {
    const bounds = this.boundsOf(entity);
    return {
      x: clamp(by.x, Math.min(0, 2 - bounds.min.x), Math.max(0, this.width - 2 - bounds.max.x)),
      y: clamp(by.y, Math.min(0, 2 - bounds.min.y), Math.max(0, this.height - 2 - bounds.max.y)),
    };
  }

  /** Lets go, and returns how hard it was thrown. */
  release(pointer: number, ms: number, throwIt: boolean): number {
    const grab = this.grabs.get(pointer);
    if (!grab) return 0;
    this.grabs.delete(pointer);
    return throwIt ? fling(this.M, grab, ms) : 0;
  }

  private stop(body: MBody): void {
    this.M.Body.setVelocity(body, { x: 0, y: 0 });
    this.M.Body.setAngularVelocity(body, 0);
  }

  private boundsOf(entity: SolidEntity): { min: Vec; max: Vec } {
    const bodies = bodiesOf(entity);
    return {
      min: {
        x: Math.min(...bodies.map((b) => b.bounds.min.x)),
        y: Math.min(...bodies.map((b) => b.bounds.min.y)),
      },
      max: {
        x: Math.max(...bodies.map((b) => b.bounds.max.x)),
        y: Math.max(...bodies.map((b) => b.bounds.max.y)),
      },
    };
  }

  /** Moves a whole dummy or object without giving it speed. Its balloons come with it. */
  private translate(entity: SolidEntity, by: Vec): void {
    const bodies = bodiesOf(entity);
    for (const body of bodies) this.M.Body.setPosition(body, add(body.position, by), false);
    if (entity.kind !== 'figure') return;
    for (const balloon of this.balloons.values()) {
      if (balloon.rope.b.body && bodies.includes(balloon.rope.b.body)) {
        this.M.Body.setPosition(balloon.body, add(balloon.body.position, by), false);
      }
    }
  }

  /** Whatever reaches the middle of a portal comes out of the next one, as fast as it went in. */
  private warp(): void {
    const portals = [...this.things.values()].filter((thing) => thing.item === 'portal');
    if (portals.length < 2) return;
    for (const entity of [...this.figures.values(), ...this.things.values()]) {
      if (entity.kind === 'thing' && entity.body.isStatic) continue;
      const at = centreOf(entity);
      const far = (portal: ThingEntity): number => length(sub(portal.body.position, at));
      const last = this.warped.get(entity.id);
      if (last && this.things.has(last.id) && far(last) < PORTAL.clear) continue;
      this.warped.delete(entity.id);
      const way = portals.findIndex((portal) => far(portal) < PORTAL.reach);
      if (way < 0 || this.isAnchored(entity)) continue;
      const exit = portals[(way + 1) % portals.length];
      this.warped.set(entity.id, exit);
      this.translate(entity, this.within(entity, sub(exit.body.position, at)));
      if (entity.kind === 'figure') this.balance.topple(entity.id);
      for (const portal of [portals[way], exit]) {
        portal.pulse = 1;
        this.emit({ type: 'warp', at: { ...portal.body.position } });
      }
    }
  }

  /** In a hand, or tied up with a rope or chain. (A balloon's string comes along.) */
  private isAnchored(entity: SolidEntity): boolean {
    if (this.isHeld(entity)) return true;
    const bodies = bodiesOf(entity);
    return [...this.ropes.values()].some(
      ({ string, a, b }) => !string && ((a.body && bodies.includes(a.body)) || (b.body && bodies.includes(b.body))),
    );
  }

  // ---------------------------------------------------------------- stepping

  /** Runs `count` sub-steps. */
  step(count: number): void {
    for (let i = 0; i < count; i++) {
      this.time += STEP_MS;
      for (const thing of this.things.values()) {
        thing.rest = Math.max(0, thing.rest - STEP_MS);
        thing.pulse = Math.max(0, thing.pulse - STEP_MS / 320);
        thing.age += STEP_MS;
      }
      for (const grab of this.grabs.values()) steer(this.M, grab);
      applyFields(this, STEP_MS, (id) => {
        this.inWind.add(id);
        this.balance.topple(id);
      });
      this.tsunami.step(STEP_MS);
      this.eruption.step(STEP_MS);
      this.hurricane.step(STEP_MS);
      this.hole.step(STEP_MS);
      this.characters.step(STEP_MS);
      this.warp();
      this.balance.step(STEP_MS);
      this.limitSpeeds();
      for (const rope of this.ropes.values()) {
        // A rope only pulls: while it hangs slack its pin does nothing.
        rope.pin.stiffness = length(sub(anchorPoint(rope.a), anchorPoint(rope.b))) > rope.length ? 1 : 0;
      }
      this.M.Engine.update(this.engine, STEP_MS);
      for (const figure of this.figures.values()) tendJoints(this.M, figure.rig.joints);
      this.contacts.read(this.engine.pairs.list, this.time);
      this.settle();
    }
    this.tidy();
  }

  private limitSpeeds(): void {
    // Three passes over the maps themselves: no spread array per sub-step.
    for (const entity of this.figures.values()) this.limitEntity(entity);
    for (const entity of this.things.values()) this.limitEntity(entity);
    for (const entity of this.balloons.values()) this.limitEntity(entity);
  }

  private limitEntity(entity: Parameters<typeof bodiesOf>[0]): void {
    for (const body of bodiesOf(entity)) {
      if (body.isStatic) continue;
      const speed = this.M.Body.getVelocity(body);
      if (speed.x * speed.x + speed.y * speed.y > TOP_SPEED * TOP_SPEED) this.M.Body.setVelocity(body, limit(speed, TOP_SPEED));
      const spin = this.M.Body.getAngularVelocity(body);
      if (Math.abs(spin) > TOP_SPIN) this.M.Body.setAngularVelocity(body, Math.sign(spin) * TOP_SPIN);
    }
  }

  /** A dummy that has all but stopped is helped to lie still instead of trembling. */
  private settle(): void {
    for (const figure of this.figures.values()) {
      const seen = this.contacts.touching.get(figure.id);
      // Never hold back a slide on ice or a ride on a belt; a standing dummy looks after itself.
      if (!seen || seen.has('ice') || seen.has('conveyor') || seen.has('spinner') || this.inWind.has(figure.id)) continue;
      if (this.balance.isUp(figure.id) || (isDead(figure) && this.time - figure.hurtAt < CRUMPLE_MS)) continue;
      let fastest = 0;
      for (const body of figure.rig.list) {
        const v = this.M.Body.getVelocity(body);
        fastest = Math.max(fastest, v.x * v.x + v.y * v.y);
      }
      // The cheap test first: most moving dummies stop here.
      if (fastest >= SETTLE.below || this.isTiedOrHeld(figure)) continue;
      // The slower it is, the firmer the help.
      const keep = fastest < SETTLE.still ? 0.955 : 0.988;
      for (const body of figure.rig.list) {
        this.M.Body.setVelocity(body, scale(this.M.Body.getVelocity(body), keep));
        this.M.Body.setAngularVelocity(body, this.M.Body.getAngularVelocity(body) * (keep - 0.05));
      }
    }
  }

  private isTiedOrHeld(figure: FigureEntity): boolean {
    for (const rope of this.ropes.values()) {
      if ((rope.a.body && this.owners.get(rope.a.body.id) === figure) || (rope.b.body && this.owners.get(rope.b.body.id) === figure)) {
        return true;
      }
    }
    if (this.isHeld(figure)) return true;
    return this.rockets.some((r) => r.owner === figure);
  }

  /** Catches anything that has slipped out of the room, and clears away what has had its time. */
  private tidy(): void {
    for (const entity of [...this.figures.values(), ...this.things.values(), ...this.balloons.values()]) {
      if (entity.kind === 'thing') {
        const life = THING_SPECS[entity.item].life;
        const held = [...this.grabs.values()].some((g) => g.entity === entity);
        if (life && entity.age > life * 1000 && !held) {
          this.emit({ type: 'expired', at: { ...entity.body.position } });
          this.remove(entity);
          continue;
        }
        if (entity.body.isStatic) continue;
      }
      const bodies = bodiesOf(entity);
      const gone = bodies.some(
        ({ position: p }) => !(p.x > -90 && p.x < this.width + 90 && p.y > -160 && p.y < this.height + 160),
      );
      if (gone) {
        this.emit({ type: 'expired', at: { x: clamp(bodies[0].position.x || 0, 0, this.width), y: 20 } });
        this.remove(entity);
      } else if (bodies.some((b) => b.position.y > this.height + 4)) {
        // Squeezed into the floor by something heavy: lift it back out. (Stopped first, because
        // Matter stretches a body's bounds along its speed.)
        for (const body of bodies) this.stop(body);
        const deepest = Math.max(...bodies.flatMap((b) => b.vertices.map((v) => v.y)));
        this.translate(entity, { x: 0, y: this.height - deepest });
      }
    }
  }

  // ---------------------------------------------------------------- looking

  /** What the dummies have been doing since the last call. One that has died does nothing more. */
  observe(): Observation {
    const alive = [...this.figures.values()].filter((figure) => !isDead(figure));
    const figures: FigureView[] = alive.map((figure) => {
      const own = new Set<MBody>(figure.rig.list);
      const tied = [...this.ropes.values()].filter(
        (r) => (r.a.body && own.has(r.a.body)) || (r.b.body && own.has(r.b.body)),
      );
      const chest = figure.rig.parts.chest;
      return {
        id: figure.id,
        x: chest.position.x,
        y: chest.position.y,
        angle: chest.angle,
        speed: length(velocityOf(this.M, figure)),
        touching: this.contacts.touching.get(figure.id) ?? new Set<Surface>(),
        inWind: this.inWind.has(figure.id),
        held: [...this.grabs.values()].some((g) => g.entity === figure),
        roped: tied.some((r) => !r.string && !r.chain),
        balloons: tied.filter((r) => r.string).length,
        rocket: this.rockets.some((r) => r.owner === figure && r.fuseMs <= 0),
        upright: this.balance.isUp(figure.id),
      };
    });
    this.contacts.touching.clear();
    this.inWind.clear();
    return { width: this.width, height: this.height, figures, magnetStuck: this.stuckToMagnet() };
  }

  private stuckToMagnet(): number {
    let most = 0;
    for (const magnet of this.things.values()) {
      if (magnet.item !== 'magnet' || !magnet.on) continue;
      let stuck = 0;
      for (const entity of [...this.figures.values(), ...this.things.values()]) {
        if (entity.kind === 'thing' && entity.body.isStatic) continue;
        const near = bodiesOf(entity).some((b) => length(sub(b.position, magnet.body.position)) < 82);
        if (near && length(velocityOf(this.M, entity)) < 2.5) stuck++;
      }
      most = Math.max(most, stuck);
    }
    return most;
  }
}
