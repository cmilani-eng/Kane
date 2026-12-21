/**
 * Ragdoll Physics — what the white dummy with the red headband does: while on its feet it walks up
 * to the nearest other dummy, hoists it overhead and throws it across the room, towards whichever
 * wall is further off. Knocking it over, or switching standing off, makes it let go.
 *
 * Called by: ragdollWorld.ts
 * Tested by: ragdollThrower.test.ts
 */
import type { Balance } from './ragdollBalance';
import { velocityOf, type FigureEntity, type Room, type SolidEntity } from './ragdollEntities';
import { THROWER_SKIN } from './ragdollDummies';
import { isDead } from './ragdollHealth';
import { clamp, length, sub, type Vec } from './ragdollMatter';

export const THROW = {
  /** How near, chest to chest, before it can take hold. */
  reach: { x: 66, y: 95 },
  walk: 1.9,
  liftMs: 620,
  /** Between one throw and the next, and before the first. */
  restMs: 1300,
  /** Too fast to catch. */
  catchSpeed: 5,
  /** Sideways: enough to cross the room, within these. */
  speed: { least: 13, most: 25 },
  up: { least: 4, most: 11 },
};
/** Chest to chest, how high it holds a dummy. */
const OVERHEAD = 72;
/** For this long after a throw the two pass through each other. */
const PASS_MS = 450;
/** What gravity adds to a speed in 1/60 s. */
const FALL = 0.278;

type Lab = Room & { readonly balance: Balance; isHeld(entity: SolidEntity): boolean };

interface Job {
  rest: number;
  victim: FigureEntity | null;
  ms: number;
  /** The way it will throw, and the turn the victim is brought to. */
  dir: 1 | -1;
  turn: number;
}

export class Throwers {
  private readonly jobs = new Map<number, Job>();
  /** Dummies that pass through a thrower for now: their own collision group, and until when. */
  private readonly passing = new Map<number, { figure: FigureEntity; group: number; until: number }>();
  private clock = 0;
  private readonly room: Lab;

  constructor(room: Lab) {
    this.room = room;
  }

  /** Whether this dummy is being held overhead. */
  holds(id: number): boolean {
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
      if (figure.skin !== THROWER_SKIN) continue;
      let job = this.jobs.get(figure.id);
      if (!job) {
        job = { rest: THROW.restMs / 2, victim: null, ms: 0, dir: 1, turn: 0 };
        this.jobs.set(figure.id, job);
      }
      this.work(figure, job, dtMs);
    }
  }

  private work(figure: FigureEntity, job: Job, dtMs: number): void {
    const { balance } = this.room;
    if (isDead(figure) || balance.stance(figure.id) !== 'up' || this.holds(figure.id)) {
      this.drop(job);
      job.rest = Math.max(job.rest, THROW.restMs / 2);
      return;
    }
    if (job.victim) {
      if (this.room.isHeld(job.victim) || isDead(job.victim)) this.drop(job);
      else this.lift(figure, job, job.victim, dtMs);
      balance.act(figure.id, 0, job.victim !== null);
      return;
    }
    job.rest = Math.max(0, job.rest - dtMs);
    const target = this.nearest(figure);
    if (!target || job.rest > 0) {
      balance.act(figure.id, 0, false);
      return;
    }
    const away = sub(target.rig.parts.chest.position, figure.rig.parts.chest.position);
    if (Math.abs(away.x) > THROW.reach.x) {
      const way = Math.sign(away.x);
      balance.act(figure.id, balance.canWalk(figure, way) ? way * THROW.walk : 0, false);
      return;
    }
    this.take(figure, job, target);
  }

  /** The nearest living dummy at about this height that is not already flying or in a hand. */
  private nearest(figure: FigureEntity): FigureEntity | null {
    const from = figure.rig.parts.chest.position;
    let best: FigureEntity | null = null;
    let near = Infinity;
    for (const other of this.room.figures.values()) {
      if (other === figure || isDead(other) || this.passing.has(other.id) || this.room.isHeld(other)) continue;
      const away = sub(other.rig.parts.chest.position, from);
      if (Math.abs(away.y) > THROW.reach.y || Math.abs(away.x) >= near) continue;
      if (length(velocityOf(this.room.M, other)) > THROW.catchSpeed) continue;
      near = Math.abs(away.x);
      best = other;
    }
    return best;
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

  private lift(figure: FigureEntity, job: Job, victim: FigureEntity, dtMs: number): void {
    job.ms += dtMs;
    this.room.balance.topple(victim.id);
    if (job.ms >= THROW.liftMs) {
      this.hurl(figure, job, victim);
      return;
    }
    // Carried as one stiff piece, turning flat on the way up.
    const { Body } = this.room.M;
    const from = figure.rig.parts.chest.position;
    const { chest } = victim.rig.parts;
    const way: Vec = {
      x: clamp((from.x - chest.position.x) * 0.16, -9, 9),
      y: clamp((from.y - OVERHEAD - chest.position.y) * 0.16, -9, 9),
    };
    const spin = clamp((job.turn - chest.angle) * 0.12, -0.16, 0.16);
    for (const body of victim.rig.list) {
      const { x, y } = sub(body.position, chest.position);
      Body.setVelocity(body, { x: way.x - y * spin, y: way.y + x * spin });
      Body.setAngularVelocity(body, spin);
    }
  }

  private hurl(figure: FigureEntity, job: Job, victim: FigureEntity): void {
    const at = { ...victim.rig.parts.chest.position };
    const across = job.dir > 0 ? this.room.width - at.x : at.x;
    // No higher than the ceiling allows.
    const up = clamp(Math.sqrt(2 * FALL * Math.max(0, at.y - 60)), THROW.up.least, THROW.up.most);
    const speed = clamp(across / 45, THROW.speed.least, THROW.speed.most);
    for (const body of victim.rig.list) this.room.M.Body.setVelocity(body, { x: job.dir * speed, y: -up });
    this.drop(job);
    job.rest = THROW.restMs;
    this.room.emit({ type: 'hurled', at, thrower: figure.id, target: victim.id });
  }

  /** Lets go, and soon after the two can bump into each other again. */
  private drop(job: Job): void {
    const pass = job.victim && this.passing.get(job.victim.id);
    if (pass) pass.until = this.clock + PASS_MS;
    job.victim = null;
  }
}
