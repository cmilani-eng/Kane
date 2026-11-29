/**
 * Ragdoll Physics — watches the experiments and says what they earn: stars for good knocks and
 * for time in the air, and a bonus the first time each goal is met. It reads only what the
 * simulation reports, so it is tested with made-up flights.
 *
 * It is hard to farm: knocks pay nothing while the dummy is in your hand, each dummy can only be
 * paid every half second, all knocks share a purse that refills slowly, and a flight stops paying
 * after ten seconds.
 *
 * Called by: RagdollPhysicsScene.ts
 * Tested by: ragdollReferee.test.ts
 */
import type { FigureView, Observation, Ref, SimEvent, Surface } from './ragdollEntities';
import type { Vec } from './ragdollMatter';
import { rewardFor, type GoalId } from './ragdollRules';

export interface Award {
  stars: number;
  /** Where in the room to show it. */
  at: Vec;
  goal?: GoalId;
}

export const KNOCK = { least: 6, most: 14, everyMs: 500, purse: 30, refillPerSecond: 5 };
export const AIR = { freeMs: 1000, stars: 4, mostSeconds: 10 };
export const LIFT_OFF_MS = 1500;
/** Three quarters of a turn: Matter's pins soak up spin, so a whole turn is rare from a throw. */
export const SPIN_RADIANS = Math.PI * 1.5;
/** Goals about flying do not count when the room's gravity is turned well down. */
const FAIR_GRAVITY = 0.9;
/** Let go this recently and a dummy still counts as being in your hand. */
const HELD_MS = 120;

interface Flight {
  /** Time in the air so far; 0 on the ground. */
  airMs: number;
  paidSeconds: number;
  takeoffAngle: number;
  windMs: number;
  bounces: number;
  slid: number;
  offIceMs: number;
  lastX: number;
  sinceKnockMs: number;
  sinceHeldMs: number;
  sinceSpringMs: number;
  /** Set while a dummy fired from the cannon has not yet landed. */
  shot: { x: number; ageMs: number } | null;
}

const freshFlight = (view: FigureView): Flight => ({
  airMs: 0,
  paidSeconds: 0,
  takeoffAngle: view.angle,
  windMs: 0,
  bounces: 0,
  slid: 0,
  offIceMs: 0,
  lastX: view.x,
  sinceKnockMs: KNOCK.everyMs,
  sinceHeldMs: 10_000,
  sinceSpringMs: 10_000,
  shot: null,
});

const STRIKERS = new Set(['ball', 'crate', 'foam', 'firework', 'bowling', 'wrecker']);

/** Bumping the walls or the ceiling is still flying; anything else is a landing. */
const isAloft = (touching: ReadonlySet<Surface>): boolean =>
  [...touching].every((surface) => surface === 'wall' || surface === 'ceiling');

export class Referee {
  private readonly done: Set<GoalId>;
  private readonly flights = new Map<number, Flight>();
  private purse = KNOCK.purse;
  private awards: Award[] = [];

  constructor(done: Iterable<GoalId> = []) {
    this.done = new Set(done);
  }

  private meet(goal: GoalId, at: Vec): void {
    if (this.done.has(goal)) return;
    this.done.add(goal);
    this.awards.push({ stars: rewardFor(goal), at: { ...at }, goal });
  }

  private pay(stars: number, at: Vec): void {
    if (stars > 0) this.awards.push({ stars, at: { ...at } });
  }

  /** Takes in `ms` of simulated time: what happened in it, and how things stood at the end. */
  judge(events: readonly SimEvent[], room: Observation, ms: number, gravity: number): Award[] {
    this.awards = [];
    this.purse = Math.min(KNOCK.purse, this.purse + (KNOCK.refillPerSecond * ms) / 1000);
    const views = new Map(room.figures.map((view) => [view.id, view]));
    for (const id of this.flights.keys()) if (!views.has(id)) this.flights.delete(id);
    for (const view of room.figures) if (!this.flights.has(view.id)) this.flights.set(view.id, freshFlight(view));

    for (const event of events) this.hear(event, views);
    for (const view of room.figures) this.watch(view, room, ms, gravity);

    if (room.figures.length >= 5) this.meet('crowd', { x: room.width / 2, y: room.height / 3 });
    if (room.magnetStuck >= 3) this.meet('magnet', { x: room.width / 2, y: room.height / 3 });
    return this.awards;
  }

  private hear(event: SimEvent, views: Map<number, FigureView>): void {
    if (event.type === 'impact') this.knock(event, views);
    else if (event.type === 'bounce' && event.target.kind === 'figure') {
      const flight = this.flights.get(event.target.id);
      if (!flight) return;
      if (event.gadget === 'spring') flight.sinceSpringMs = 0;
      else if (event.gadget === 'trampoline' && ++flight.bounces >= 3) this.meet('bounce', event.at);
    } else if (event.type === 'fired' && event.target?.kind === 'figure') {
      const flight = this.flights.get(event.target.id);
      const view = views.get(event.target.id);
      if (flight && view) flight.shot = { x: event.at.x, ageMs: 0 };
    }
  }

  private knock(event: Extract<SimEvent, { type: 'impact' }>, views: Map<number, FigureView>): void {
    const sides: [Ref, Ref][] = [
      [event.a, event.b],
      [event.b, event.a],
    ];
    let paid = false;
    for (const [one, other] of sides) {
      if (one.kind !== 'figure') continue;
      const view = views.get(one.id);
      const flight = this.flights.get(one.id);
      if (!view || !flight || view.held || flight.sinceHeldMs < HELD_MS) continue;
      if (other.kind === 'thing') {
        if (STRIKERS.has(other.item) && event.speed >= 7) this.meet('strike', event.at);
        if (other.item === 'weight' && event.speed >= 4) this.meet('heavy', event.at);
      }
      if (paid || event.speed < KNOCK.least || flight.sinceKnockMs < KNOCK.everyMs) continue;
      const worth = Math.min(KNOCK.most, Math.round(2 + (event.speed - KNOCK.least) * 0.9));
      const stars = Math.min(worth, Math.floor(this.purse));
      if (stars <= 0) continue;
      this.purse -= stars;
      flight.sinceKnockMs = 0;
      paid = true;
      this.pay(stars, event.at);
    }
  }

  private watch(view: FigureView, room: Observation, ms: number, gravity: number): void {
    const flight = this.flights.get(view.id);
    if (!flight) return;
    const at = { x: view.x, y: view.y };
    flight.sinceKnockMs += ms;
    flight.sinceSpringMs += ms;
    flight.sinceHeldMs = view.held ? 0 : flight.sinceHeldMs + ms;
    const fair = gravity >= FAIR_GRAVITY;

    this.watchSlide(flight, view, ms);
    this.watchShot(flight, view, room, ms, at);
    if (view.touching.has('floor')) flight.bounces = 0;
    if (flight.sinceSpringMs < 1600 && view.y < room.height * 0.2 && !view.held) this.meet('skyhigh', at);
    if (view.rocket && view.y < room.height * 0.22 && !view.held) this.meet('rocket', at);

    // A dummy on its own feet is never flying, even between one footfall and the next.
    const flying = !view.upright && isAloft(view.touching) && !view.held && !view.roped && fair;
    if (!flying) {
      flight.airMs = 0;
      flight.paidSeconds = 0;
      flight.windMs = 0;
      flight.takeoffAngle = view.angle;
      return;
    }
    flight.airMs += ms;
    if (view.inWind) flight.windMs += ms;
    if (view.balloons > 0 && view.y < room.height * 0.27) this.meet('balloons', at);
    if (flight.windMs >= 3000) this.meet('windy', at);
    if (flight.airMs >= LIFT_OFF_MS) this.meet('liftoff', at);
    if (flight.airMs >= 6000) this.meet('hangtime', at);
    if (Math.abs(view.angle - flight.takeoffAngle) >= SPIN_RADIANS) this.meet('spin', at);
    const seconds = Math.min(AIR.mostSeconds, Math.floor((flight.airMs - AIR.freeMs) / 1000));
    if (seconds > flight.paidSeconds) {
      this.pay((seconds - flight.paidSeconds) * AIR.stars, at);
      flight.paidSeconds = seconds;
    }
  }

  private watchSlide(flight: Flight, view: FigureView, ms: number): void {
    if (view.touching.has('ice') && !view.held) {
      flight.slid += Math.abs(view.x - flight.lastX);
      flight.offIceMs = 0;
      if (flight.slid >= 220) this.meet('skater', { x: view.x, y: view.y });
    } else {
      flight.offIceMs += ms;
      if (flight.offIceMs > 500 || view.touching.has('floor') || view.held) flight.slid = 0;
    }
    flight.lastX = view.x;
  }

  private watchShot(flight: Flight, view: FigureView, room: Observation, ms: number, at: Vec): void {
    const shot = flight.shot;
    if (!shot) return;
    shot.ageMs += ms;
    if (view.held) {
      flight.shot = null;
      return;
    }
    if (Math.abs(view.x - shot.x) >= room.width * 0.5) {
      this.meet('cannonball', at);
      flight.shot = null;
      return;
    }
    // The first moment it may be called landed: by then it is clear of the cannon.
    const landed = shot.ageMs > 150 && [...view.touching].some((s) => s !== 'cannon' && s !== 'wall' && s !== 'ceiling');
    if (landed || shot.ageMs > 6000) flight.shot = null;
  }
}
