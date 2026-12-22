/**
 * Ragdoll Physics — what the characters do while on their feet. Each walks up to the nearest dummy
 * it is interested in, then:
 *  - the white dummy with the red headband hoists it overhead and throws it across the room;
 *  - the rainbow boss lifts it to its mouth and swallows it (a soldier it must wear down first);
 *  - the soldier, who is on the player's side, punches the two hostile ones and leaves the rest be;
 *  - the medic patches up whoever is worn down, and gets the fallen back up, but not the hostile ones;
 *  - the clown ties balloons on until its friend floats away;
 *  - the footballer goes for loose objects instead, and kicks them across the room.
 * The DJ stays put: plain and white dummies nearby stop what they are doing and dance.
 * Knocking a character over, or switching standing off, makes it let go.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollCharacters.test.ts
 */
import type { Balance } from './ragdollBalance';
import { velocityOf, type Anchor, type BalloonEntity, type Entity, type FigureEntity, type Room, type SimEvent, type SolidEntity, type ThingEntity } from './ragdollEntities';
import { isHostile, roleOf, type Role } from './ragdollDummies';
import { isDead } from './ragdollHealth';
import { add, clamp, length, sub, type MBody, type Vec } from './ragdollMatter';
import { THING_SPECS, type ThingId } from './ragdollThings';

/** In units per 1/60 s. */
const WALK: Record<Role, number> = {
  plain: 0,
  thrower: 1.9,
  soldier: 2.3,
  boss: 1.7,
  medic: 2.3,
  clown: 1.8,
  footballer: 2.6,
  dj: 0,
};
/** Between one deed and the next. Before the first it waits half as long. */
const REST_MS: Record<Role, number> = {
  plain: 0,
  thrower: 1300,
  soldier: 850,
  boss: 1300,
  medic: 1200,
  clown: 1500,
  footballer: 900,
  dj: 0,
};
const LIFT_MS = 620;
const WIND_UP_MS = 700;
/** Half a plain dummy's width, and how much further than touching an arm reaches. */
const HALF_WIDE = 23;
const ARM = 20;
/** Too fast to catch. */
const CATCH_SPEED = 5;
export const THROW = {
  /** Sideways: enough to cross the room, within these. */
  speed: { least: 13, most: 25 },
  up: { least: 4, most: 11 },
};
/** A punch: the health it takes and the push it gives. */
export const PUNCH = {
  soldier: { damage: 50, out: 9, up: 5 },
  boss: { damage: 50, out: 12, up: 7 },
};
/** The boss can swallow a soldier with no more health than this. */
export const WORN_DOWN = 100;
/** The health a medic gives back at a time. */
export const HEAL = 40;
/** Enough balloons to carry a dummy off. */
const BALLOONS = 4;
const KICK = { out: 15, up: 5 };
const KICKABLE: ReadonlySet<ThingId> = new Set<ThingId>(['ball', 'crate', 'foam', 'domino', 'bowling']);
/** How far the DJ's music carries, and how long a beat lasts. */
export const DJ = { reach: 240, beatMs: 420 };
const MOVES = ['up', 'left', 'up', 'right'] as const;
/** Chest to chest, how high the white dummy holds another; and from the boss's chest to its mouth. */
const OVERHEAD = 72;
const MOUTH = 25;
/** For this long after letting go the two pass through each other. */
const PASS_MS = 450;
/** How long the punching arm stays out. */
const JAB_MS = 240;
/** What gravity adds to a speed in 1/60 s. */
const FALL = 0.278;

type Lab = Room & {
  readonly balance: Balance;
  isHeld(entity: SolidEntity): boolean;
  hurt(figure: FigureEntity, damage: number): void;
  remove(entity: Entity): void;
  addBalloon(anchor: Anchor, color?: number): BalloonEntity | null;
};

interface Job {
  rest: number;
  victim: FigureEntity | null;
  ms: number;
  /** The way it throws or punches, and the turn the victim is brought to. */
  dir: 1 | -1;
  turn: number;
  jabMs: number;
  /** How long the boss has been winding up. */
  windMs: number;
}

export class Characters {
  private readonly jobs = new Map<number, Job>();
  /** What passes through a character for now: its own collision group, and until when. */
  private readonly passing = new Map<number, { bodies: readonly MBody[]; group: number; until: number }>();
  private readonly dancing = new Set<number>();
  /** The last beat each DJ was heard on. */
  private readonly beaten = new Map<number, number>();
  private clock = 0;
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  /** Whether this dummy is being carried. */
  private holds(id: number): boolean {
    for (const job of this.jobs.values()) if (job.victim?.id === id) return true;
    return false;
  }

  clear(): void {
    this.jobs.clear();
    this.passing.clear();
    this.dancing.clear();
    this.beaten.clear();
  }

  /** Something has left the room. */
  forget(id: number): void {
    const job = this.jobs.get(id);
    if (job) this.drop(job);
    this.jobs.delete(id);
    for (const other of this.jobs.values()) if (other.victim?.id === id) other.victim = null;
    this.passing.delete(id);
    this.dancing.delete(id);
    this.beaten.delete(id);
  }

  step(dtMs: number): void {
    this.clock += dtMs;
    for (const [id, pass] of this.passing) {
      if (this.clock < pass.until || this.holds(id)) continue;
      for (const body of pass.bodies) body.collisionFilter.group = pass.group;
      this.passing.delete(id);
    }
    for (const figure of this.room.figures.values()) {
      const role = roleOf(figure.skin);
      if (this.hearsMusic(figure, role)) {
        this.dance(figure);
        continue;
      }
      if (this.dancing.delete(figure.id)) this.room.balance.act(figure.id, 0, 'down');
      if (role === 'plain' || role === 'dj') continue;
      let job = this.jobs.get(figure.id);
      if (!job) {
        job = { rest: REST_MS[role] / 2, victim: null, ms: 0, dir: 1, turn: 0, jabMs: 0, windMs: 0 };
        this.jobs.set(figure.id, job);
      }
      this.work(figure, role, job, dtMs);
    }
  }

  private isPlaying(figure: FigureEntity): boolean {
    return roleOf(figure.skin) === 'dj' && !isDead(figure) && this.room.balance.stance(figure.id) === 'up';
  }

  /** The other characters are too busy to dance. */
  private hearsMusic(figure: FigureEntity, role: Role): boolean {
    if (role === 'dj') return this.isPlaying(figure);
    if ((role !== 'plain' && role !== 'thrower') || isDead(figure) || this.room.balance.stance(figure.id) !== 'up') return false;
    const { position } = figure.rig.parts.chest;
    for (const dj of this.room.figures.values()) {
      if (this.isPlaying(dj) && length(sub(dj.rig.parts.chest.position, position)) < DJ.reach) return true;
    }
    return false;
  }

  /** Everyone keeps the same time: arms about, and a step to either side. */
  private dance(figure: FigureEntity): void {
    const { balance } = this.room;
    const job = this.jobs.get(figure.id);
    if (job) this.drop(job);
    this.dancing.add(figure.id);
    const beat = Math.floor(this.clock / DJ.beatMs);
    const way = beat % 2 === 0 ? 1 : -1;
    balance.act(figure.id, balance.canWalk(figure, way) ? way * 0.7 : 0, MOVES[beat % MOVES.length]);
    if (roleOf(figure.skin) !== 'dj' || beat % 2 !== 0 || this.beaten.get(figure.id) === beat) return;
    this.beaten.set(figure.id, beat);
    this.trick('beat', figure, add(figure.rig.parts.chest.position, { x: 0, y: -50 }));
  }

  private trick(what: Extract<SimEvent, { type: 'trick' }>['what'], figure: FigureEntity, at: Vec): void {
    this.room.emit({ type: 'trick', what, at: { ...at }, by: figure.id });
  }

  private work(figure: FigureEntity, role: Role, job: Job, dtMs: number): void {
    const { balance } = this.room;
    if (isDead(figure) || balance.stance(figure.id) !== 'up' || this.holds(figure.id)) {
      this.drop(job);
      job.jabMs = 0;
      job.rest = Math.max(job.rest, REST_MS[role] / 2);
      return;
    }
    if (job.victim) {
      if (this.room.isHeld(job.victim) || (role === 'thrower' && isDead(job.victim))) this.drop(job);
      else this.lift(figure, role, job, job.victim, dtMs);
      balance.act(figure.id, 0, job.victim ? 'up' : 'down');
      return;
    }
    job.rest = Math.max(0, job.rest - dtMs);
    job.jabMs = Math.max(0, job.jabMs - dtMs);
    const arms = job.jabMs > 0 ? (job.dir > 0 ? 'right' : 'left') : 'down';
    const target = role === 'footballer' ? this.nearestBall(figure) : this.nearest(figure, role);
    if (!target) {
      balance.act(figure.id, 0, arms);
      return;
    }
    const { x } = target.kind === 'thing' ? target.body.position : target.rig.parts.chest.position;
    const wide = target.kind === 'thing' ? THING_SPECS[target.item].w / 2 : HALF_WIDE * target.rig.size;
    const away = x - figure.rig.parts.chest.position.x;
    if (Math.abs(away) > HALF_WIDE * figure.rig.size + wide + ARM) {
      const way = Math.sign(away);
      // The white dummy gets its breath back between throws; the other two keep coming.
      const go = (role !== 'thrower' || job.rest <= 0) && balance.canWalk(figure, way);
      balance.act(figure.id, go ? way * WALK[role] : 0, arms);
      return;
    }
    balance.act(figure.id, 0, arms);
    if (job.rest > 0) return;
    if (target.kind === 'thing') {
      this.kick(figure, job, target);
      return;
    }
    if (role === 'boss' && roleOf(target.skin) === 'soldier' && target.health > WORN_DOWN) {
      this.windUp(figure, job, target, dtMs);
      return;
    }
    if (role === 'soldier') this.punch(figure, job, target, PUNCH.soldier, REST_MS.soldier);
    else if (role === 'medic') this.heal(figure, job, target);
    else if (role === 'clown') this.tieBalloon(figure, job, target);
    else this.take(figure, job, target);
  }

  /** The boss is slow: it raises its arms for a moment first, and lets a soldier get up. */
  private windUp(figure: FigureEntity, job: Job, target: FigureEntity, dtMs: number): void {
    if (this.room.balance.stance(target.id) !== 'up') {
      job.windMs = 0;
      return;
    }
    job.windMs += dtMs;
    this.room.balance.act(figure.id, 0, 'up');
    if (job.windMs < WIND_UP_MS) return;
    job.windMs = 0;
    this.punch(figure, job, target, PUNCH.boss, REST_MS.boss);
  }

  private wants(role: Role, other: FigureEntity): boolean {
    const theirs = roleOf(other.skin);
    // The boss clears its plate: it eats the fallen too.
    if (role === 'boss') return theirs !== 'boss';
    if (role === 'medic') return !isHostile(other.skin) && other.health < other.full;
    if (isDead(other)) return false;
    if (role === 'soldier') return isHostile(other.skin);
    if (role === 'clown') return theirs !== 'boss' && theirs !== 'clown' && this.balloonsOn(other) < BALLOONS;
    // Soldiers are too strong for the white dummy, and the boss is far too heavy.
    return theirs !== 'soldier' && theirs !== 'boss';
  }

  /** The nearest dummy it wants that is within reach upwards and not already flying or in a hand. */
  private nearest(figure: FigureEntity, role: Role): FigureEntity | null {
    const from = figure.rig.parts.chest.position;
    let best: FigureEntity | null = null;
    let near = Infinity;
    for (const other of this.room.figures.values()) {
      if (other === figure || !this.wants(role, other) || this.passing.has(other.id) || this.room.isHeld(other)) continue;
      const at = other.rig.parts.chest.position;
      // How high its chest is over the soles of this one.
      const high = from.y + 77 * figure.rig.size - at.y;
      if (high < -20 || high > 95 + 77 * Math.max(figure.rig.size, other.rig.size)) continue;
      if (Math.abs(at.x - from.x) >= near || length(velocityOf(this.room.M, other)) > CATCH_SPEED) continue;
      near = Math.abs(at.x - from.x);
      best = other;
    }
    return best;
  }

  private balloonsOn(figure: FigureEntity): number {
    let count = 0;
    for (const { rope } of this.room.balloons.values()) if (rope.b.body && figure.rig.list.includes(rope.b.body)) count++;
    return count;
  }

  /** The nearest thing worth kicking that is down by its feet. */
  private nearestBall(figure: FigureEntity): ThingEntity | null {
    const from = figure.rig.parts.chest.position;
    let best: ThingEntity | null = null;
    let near = Infinity;
    for (const thing of this.room.things.values()) {
      if (!KICKABLE.has(thing.item) || this.passing.has(thing.id) || this.room.isHeld(thing)) continue;
      const at = thing.body.position;
      const high = from.y + 77 - at.y;
      if (high < -20 || high > 70 || Math.abs(at.x - from.x) >= near) continue;
      near = Math.abs(at.x - from.x);
      best = thing;
    }
    return best;
  }

  /** Puts a character's arm out towards what it is dealing with, and starts its rest. */
  private reachOut(figure: FigureEntity, role: Role, job: Job, x: number): void {
    job.dir = x >= figure.rig.parts.chest.position.x ? 1 : -1;
    job.jabMs = JAB_MS;
    job.rest = REST_MS[role];
  }

  private heal(figure: FigureEntity, job: Job, target: FigureEntity): void {
    const { position } = target.rig.parts.chest;
    this.reachOut(figure, 'medic', job, position.x);
    target.health = Math.min(target.full, target.health + HEAL);
    this.trick('heal', figure, position);
  }

  private tieBalloon(figure: FigureEntity, job: Job, target: FigureEntity): void {
    const { chest } = target.rig.parts;
    this.reachOut(figure, 'clown', job, chest.position.x);
    if (this.room.addBalloon({ body: chest, at: { x: 0, y: 0 } }, this.balloonsOn(target))) this.trick('balloon', figure, chest.position);
  }

  /** Always towards the further wall, so that nothing gets stuck in a corner: it passes the kicker by. */
  private kick(figure: FigureEntity, job: Job, thing: ThingEntity): void {
    const { body } = thing;
    this.reachOut(figure, 'footballer', job, body.position.x);
    const way = body.position.x < this.room.width / 2 ? 1 : -1;
    const heft = clamp((2 / body.mass) ** 0.3, 0.5, 1);
    this.passing.set(thing.id, { bodies: [body], group: body.collisionFilter.group, until: this.clock + PASS_MS });
    body.collisionFilter.group = figure.rig.list[0].collisionFilter.group;
    this.room.M.Body.setVelocity(body, { x: way * KICK.out * heft, y: -KICK.up * heft });
    this.trick('kick', figure, body.position);
  }

  private punch(
    figure: FigureEntity,
    job: Job,
    target: FigureEntity,
    { damage, out, up }: { damage: number; out: number; up: number },
    restMs: number,
  ): void {
    const { chest } = target.rig.parts;
    const from = figure.rig.parts.chest.position;
    job.dir = chest.position.x >= from.x ? 1 : -1;
    job.jabMs = JAB_MS;
    job.rest = restMs;
    this.room.emit({
      type: 'punch',
      at: { x: (chest.position.x + from.x) / 2, y: Math.max(chest.position.y, from.y) - 12 },
      by: figure.id,
      target: target.id,
    });
    // The boss is too heavy to be knocked off its feet by a punch.
    if (roleOf(target.skin) !== 'boss') {
      this.room.balance.topple(target.id);
      for (const body of target.rig.list) this.room.M.Body.setVelocity(body, { x: job.dir * out, y: -up });
    }
    this.room.hurt(target, damage);
  }

  private take(figure: FigureEntity, job: Job, victim: FigureEntity): void {
    const chest = victim.rig.parts.chest;
    job.victim = victim;
    job.ms = 0;
    job.dir = figure.rig.parts.chest.position.x < this.room.width / 2 ? 1 : -1;
    // Flat on its back or front, whichever quarter turn is nearest.
    job.turn = (Math.round(chest.angle / Math.PI - 0.5 * job.dir) + 0.5 * job.dir) * Math.PI;
    // The two must not push each other over while one is on top of the other.
    this.passing.set(victim.id, { bodies: victim.rig.list, group: victim.rig.list[0].collisionFilter.group, until: Infinity });
    const group = figure.rig.list[0].collisionFilter.group;
    for (const body of victim.rig.list) body.collisionFilter.group = group;
    this.room.balance.topple(victim.id);
  }

  private lift(figure: FigureEntity, role: Role, job: Job, victim: FigureEntity, dtMs: number): void {
    job.ms += dtMs;
    this.room.balance.topple(victim.id);
    if (role === 'boss') victim.swallowed = clamp((job.ms / LIFT_MS - 0.5) * 2, 0, 1);
    if (job.ms >= LIFT_MS) {
      if (role === 'boss') this.swallow(figure, job, victim);
      else this.hurl(figure, job, victim);
      return;
    }
    // Carried as one stiff piece, turning flat on the way up.
    const { Body } = this.room.M;
    const from = figure.rig.parts.chest.position;
    const { chest } = victim.rig.parts;
    const above = role === 'boss' ? MOUTH * figure.rig.size : OVERHEAD;
    const way: Vec = {
      x: clamp((from.x - chest.position.x) * 0.16, -9, 9),
      y: clamp((from.y - above - chest.position.y) * 0.16, -9, 9),
    };
    const spin = clamp((job.turn - chest.angle) * 0.12, -0.16, 0.16);
    for (const body of victim.rig.list) {
      const { x, y } = sub(body.position, chest.position);
      Body.setVelocity(body, { x: way.x - y * spin, y: way.y + x * spin });
      Body.setAngularVelocity(body, spin);
    }
  }

  private swallow(figure: FigureEntity, job: Job, victim: FigureEntity): void {
    const at = add(figure.rig.parts.chest.position, { x: 0, y: -MOUTH * figure.rig.size });
    job.victim = null;
    job.rest = REST_MS.boss;
    this.room.emit({ type: 'eaten', at, by: figure.id, target: victim.id });
    this.room.remove(victim);
  }

  private hurl(figure: FigureEntity, job: Job, victim: FigureEntity): void {
    const at = { ...victim.rig.parts.chest.position };
    const across = job.dir > 0 ? this.room.width - at.x : at.x;
    // No higher than the ceiling allows.
    const up = clamp(Math.sqrt(2 * FALL * Math.max(0, at.y - 60)), THROW.up.least, THROW.up.most);
    const speed = clamp(across / 45, THROW.speed.least, THROW.speed.most);
    for (const body of victim.rig.list) this.room.M.Body.setVelocity(body, { x: job.dir * speed, y: -up });
    this.drop(job);
    job.rest = REST_MS.thrower;
    this.room.emit({ type: 'hurled', at, thrower: figure.id, target: victim.id });
  }

  /** Lets go, and soon after the two can bump into each other again. */
  private drop(job: Job): void {
    const { victim } = job;
    if (!victim) return;
    const pass = this.passing.get(victim.id);
    if (pass) pass.until = this.clock + PASS_MS;
    victim.swallowed = 0;
    job.victim = null;
  }
}
