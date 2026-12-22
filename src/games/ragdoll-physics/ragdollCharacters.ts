/**
 * Ragdoll Physics — what the characters do while on their feet. Each walks up to the nearest dummy
 * it is interested in, then:
 *  - the white dummy with the red headband hoists it overhead and throws it across the room;
 *  - the rainbow boss lifts it to its mouth and swallows it (a soldier it must wear down first);
 *  - the soldier, who is on the player's side, punches the two hostile ones and leaves the rest be.
 * Knocking a character over, or switching standing off, makes it let go.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollCharacters.test.ts
 */
import type { Balance } from './ragdollBalance';
import { velocityOf, type Entity, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { isHostile, roleOf, type Role } from './ragdollDummies';
import { isDead } from './ragdollHealth';
import { add, clamp, length, sub, type Vec } from './ragdollMatter';

/** In units per 1/60 s. */
const WALK: Record<Role, number> = { plain: 0, thrower: 1.9, soldier: 2.3, boss: 1.7 };
/** Between one deed and the next. Before the first it waits half as long. */
const REST_MS: Record<Role, number> = { plain: 0, thrower: 1300, soldier: 850, boss: 1300 };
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
  /** Dummies that pass through a character for now: their own collision group, and until when. */
  private readonly passing = new Map<number, { figure: FigureEntity; group: number; until: number }>();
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
  }

  /** Something has left the room. */
  forget(id: number): void {
    const job = this.jobs.get(id);
    if (job) this.drop(job);
    this.jobs.delete(id);
    for (const other of this.jobs.values()) if (other.victim?.id === id) other.victim = null;
    this.passing.delete(id);
  }

  step(dtMs: number): void {
    this.clock += dtMs;
    for (const [id, pass] of this.passing) {
      if (this.clock < pass.until || this.holds(id)) continue;
      for (const body of pass.figure.rig.list) body.collisionFilter.group = pass.group;
      this.passing.delete(id);
    }
    for (const figure of this.room.figures.values()) {
      const role = roleOf(figure.skin);
      if (role === 'plain') continue;
      let job = this.jobs.get(figure.id);
      if (!job) {
        job = { rest: REST_MS[role] / 2, victim: null, ms: 0, dir: 1, turn: 0, jabMs: 0, windMs: 0 };
        this.jobs.set(figure.id, job);
      }
      this.work(figure, role, job, dtMs);
    }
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
    const target = this.nearest(figure, role);
    if (!target) {
      balance.act(figure.id, 0, arms);
      return;
    }
    const away = target.rig.parts.chest.position.x - figure.rig.parts.chest.position.x;
    if (Math.abs(away) > HALF_WIDE * (figure.rig.size + target.rig.size) + ARM) {
      const way = Math.sign(away);
      // The white dummy gets its breath back between throws; the other two keep coming.
      const go = (role !== 'thrower' || job.rest <= 0) && balance.canWalk(figure, way);
      balance.act(figure.id, go ? way * WALK[role] : 0, arms);
      return;
    }
    balance.act(figure.id, 0, arms);
    if (job.rest > 0) return;
    if (role === 'boss' && roleOf(target.skin) === 'soldier' && target.health > WORN_DOWN) {
      this.windUp(figure, job, target, dtMs);
      return;
    }
    if (role === 'soldier') this.punch(figure, job, target, PUNCH.soldier, REST_MS.soldier);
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
    if (isDead(other)) return false;
    if (role === 'soldier') return isHostile(other.skin);
    // Soldiers are too strong for the white dummy, and the boss is far too heavy.
    return theirs === 'plain' || theirs === 'thrower';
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
    this.passing.set(victim.id, { figure: victim, group: victim.rig.list[0].collisionFilter.group, until: Infinity });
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
