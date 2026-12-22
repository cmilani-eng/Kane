/**
 * Ragdoll Physics — carries out what each mouse press or finger does, following the table in
 * ragdollControls.ts: grabbing and throwing, sliding and turning gadgets, and using the chosen
 * tool on a tap. Several fingers can hold things at once. It reports back what happened so the
 * scene can answer with a sound, a puff or a word of advice.
 *
 * Called by: RagdollPhysicsScene.ts
 * Tested by: ragdollHands.test.ts
 */
import { TAP_PIXELS, isTap, planPress, planTap, type PressPlan, type TapPlan } from './ragdollControls';
import { BOSS_SKIN, COLOURS, type DummyChoice } from './ragdollDummies';
import type { Anchor, Entity } from './ragdollEntities';
import { add, sub, toLocal, type Vec } from './ragdollMatter';
import { isItem, type ItemId, type Tool } from './ragdollRules';
import { THING_SPECS, type ThingId } from './ragdollThings';
import type { Pick, RagdollWorld } from './ragdollWorld';

export type Told =
  | { kind: 'placed' | 'removed' | 'balloon' | 'rocket' | 'roped' | 'rope-start' | 'turned' | 'reversed'; at: Vec }
  | { kind: 'magnet'; on: boolean; at: Vec }
  | { kind: 'thrown'; speed: number }
  | { kind: 'full'; figures: boolean }
  /** The boss is only put down once the player has said they are sure. */
  | { kind: 'boss'; at: Vec }
  | { kind: 'need-target' | 'rope-bad' };

export interface HandsHost {
  world(): RagdollWorld;
  tool(): Tool;
  /** Which dummy the dummy tool puts down. */
  dummy(): DummyChoice;
  paused(): boolean;
  tell(told: Told): void;
}

interface Press {
  plan: PressPlan;
  pick: Pick | null;
  start: Vec;
  startPixel: Vec;
  startMs: number;
  /** The furthest the pointer has strayed, in screen pixels. */
  strayed: number;
  /** From the pointer to a gadget's middle, kept while sliding it. */
  hold: Vec;
}

export class Hands {
  /** The first end of a rope that is being tied. */
  private ropeStart: Anchor | null = null;
  private readonly presses = new Map<number, Press>();
  private nextSkin = 0;
  private nextColor = 0;
  private readonly host: HandsHost;

  constructor(host: HandsHost) {
    this.host = host;
  }

  /** Where the waiting end of a rope is, if there is one and what it is tied to is still there. */
  ropeWaiting(): Vec | null {
    const end = this.ropeStart;
    if (!end) return null;
    if (end.body && !this.host.world().owner(end.body)) {
      this.ropeStart = null;
      return null;
    }
    return end.body ? { ...end.body.position } : end.at;
  }

  forgetRope(): void {
    this.ropeStart = null;
  }

  down(pointer: number, at: Vec, pixel: Vec, ms: number, reach: number): void {
    const world = this.host.world();
    const pick = world.pick(at, reach);
    const plan = planPress(this.host.tool(), pick);
    let hold = { x: 0, y: 0 };
    if (pick?.kind === 'solid') {
      if (plan === 'grab') world.grab(pointer, pick.entity, pick.body, at, ms);
      if (plan === 'move-gadget') hold = sub(pick.body.position, at);
    }
    this.presses.set(pointer, { plan, pick, start: at, startPixel: pixel, startMs: ms, strayed: 0, hold });
  }

  move(pointer: number, at: Vec, pixel: Vec, ms: number): void {
    const press = this.presses.get(pointer);
    if (!press) return;
    press.strayed = Math.max(press.strayed, Math.hypot(pixel.x - press.startPixel.x, pixel.y - press.startPixel.y));
    const world = this.host.world();
    if (press.plan === 'grab') {
      world.dragTo(pointer, at, ms, this.host.paused());
      return;
    }
    if (press.strayed <= TAP_PIXELS || !press.pick) return;
    if (press.plan === 'move-gadget' && press.pick.kind === 'solid' && press.pick.entity.kind === 'thing') {
      if (world.things.has(press.pick.entity.id)) world.moveThing(press.pick.entity, add(at, press.hold));
    } else if (press.plan === 'turn-gadget' && press.pick.kind === 'handle') {
      const { thing } = press.pick;
      const { x, y } = thing.body.position;
      if (world.things.has(thing.id)) world.turnThing(thing, Math.atan2(at.y - y, at.x - x));
    }
  }

  /** `overBin` means the pointer was let go on the toolbox's bin, which throws the thing away. */
  up(pointer: number, at: Vec, ms: number, overBin: boolean): void {
    const press = this.presses.get(pointer);
    if (!press) return;
    this.presses.delete(pointer);
    const world = this.host.world();
    const tapped = isTap(press.strayed, ms - press.startMs);

    if (overBin && !tapped && press.plan !== 'turn-gadget') {
      world.release(pointer, ms, false);
      if (press.pick?.kind === 'solid') this.take(press.pick.entity, press.pick.body.position);
      return;
    }
    if (press.plan === 'grab') {
      const speed = world.release(pointer, ms, !tapped && !this.host.paused());
      if (speed > 0) this.host.tell({ kind: 'thrown', speed });
    }
    if (!tapped) return;
    // A tap on a turning handle gives it one click round.
    if (press.plan === 'turn-gadget' && press.pick?.kind === 'handle') {
      this.turnBy(press.pick.thing.id, 1);
      return;
    }
    this.tap(planTap(this.host.tool(), press.pick), press.pick, press.start, at);
  }

  /** Whether any finger or the mouse is down in the room right now. */
  busy(): boolean {
    return this.presses.size > 0;
  }

  /** The pointer was lost (the window lost focus, or a box opened): let go without doing anything. */
  cancel(): void {
    for (const pointer of this.presses.keys()) this.host.world().release(pointer, 0, false);
    this.presses.clear();
  }

  /** Right-click: remove what is under the mouse. */
  removeAt(at: Vec, reach: number): void {
    const pick = this.host.world().pick(at, reach);
    if (pick) this.remove(pick, at);
  }

  /** The mouse wheel turns the gadget under the pointer, one click at a time. */
  wheel(at: Vec, direction: number, reach: number): void {
    const pick = this.host.world().pick(at, reach);
    if (pick?.kind === 'handle') this.turnBy(pick.thing.id, direction);
    else if (pick?.kind === 'solid' && pick.entity.kind === 'thing') this.turnBy(pick.entity.id, direction);
  }

  private turnBy(id: number, direction: number): void {
    const world = this.host.world();
    const thing = world.things.get(id);
    if (!thing || THING_SPECS[thing.item].handle === 0) return;
    world.turnThing(thing, thing.angle + Math.sign(direction) * (Math.PI / 12));
    this.host.tell({ kind: 'turned', at: { ...thing.body.position } });
  }

  private take(entity: Entity, at: Vec): void {
    const world = this.host.world();
    const spot = { ...at };
    if (entity.kind === 'balloon') world.pop(entity);
    else world.remove(entity);
    this.host.tell({ kind: 'removed', at: spot });
  }

  private remove(pick: Pick, at: Vec): void {
    if (pick.kind === 'rope') this.take(pick.rope, at);
    else if (pick.kind === 'handle') this.take(pick.thing, pick.thing.body.position);
    else this.take(pick.entity, pick.body.position);
  }

  private tap(plan: TapPlan, pick: Pick | null, at: Vec, released: Vec): void {
    const world = this.host.world();
    const solid = pick?.kind === 'solid' ? pick : null;
    const full = (figures = false): void => this.host.tell({ kind: 'full', figures });

    if (plan === 'remove' && pick) {
      this.remove(pick, at);
    } else if (plan === 'pop' && solid?.entity.kind === 'balloon') {
      world.pop(solid.entity);
    } else if (plan === 'boom') {
      world.boom(released);
    } else if (plan === 'place') {
      const tool = this.host.tool();
      if (isItem(tool)) this.put(tool, released);
    } else if (plan === 'use-gadget' && solid?.entity.kind === 'thing') {
      const result = world.tapThing(solid.entity);
      const spot = { ...solid.body.position };
      if (result === 'magnet-on' || result === 'magnet-off') this.host.tell({ kind: 'magnet', on: result === 'magnet-on', at: spot });
      else if (result === 'turned' || result === 'reversed') this.host.tell({ kind: result, at: spot });
    } else if (plan === 'tie-balloon' && solid) {
      if (world.addBalloon({ body: solid.body, at: toLocal(solid.body, at) }, this.nextColor)) {
        this.nextColor++;
        this.host.tell({ kind: 'balloon', at });
      } else full();
    } else if (plan === 'strap-rocket' && solid && solid.entity.kind !== 'balloon') {
      if (world.addRocket(solid.entity, solid.body, at)) this.host.tell({ kind: 'rocket', at });
      else if (world.full('rocket')) full();
    } else if (plan === 'loose-rocket') {
      if (!world.full('rocket') && world.addThing('firework', released.x, released.y)) {
        this.host.tell({ kind: 'rocket', at: released });
      } else full();
    } else if (plan === 'rope-end') {
      this.ropeEnd(solid ? { body: solid.body, at: toLocal(solid.body, at) } : { body: null, at: { ...at } }, at);
    } else if (plan === 'need-target') {
      this.host.tell({ kind: 'need-target' });
    }
  }

  private put(item: ItemId, at: Vec): void {
    const world = this.host.world();
    // Only the objects `planTap` calls placeable arrive here; they share their names with things.
    const choice = this.host.dummy();
    const skin = choice === 'mix' ? this.nextSkin : choice;
    if (item === 'dummy' && skin === BOSS_SKIN && !world.full('figure')) {
      this.host.tell({ kind: 'boss', at: { ...at } });
      return;
    }
    const made = item === 'dummy' ? world.addFigure(at.x, at.y, skin) : world.addThing(item as ThingId, at.x, at.y);
    if (!made) {
      this.host.tell({ kind: 'full', figures: item === 'dummy' });
      return;
    }
    // Round the colours, so the view makes one set of pictures per colour, not per dummy ever placed.
    if (item === 'dummy' && choice === 'mix') this.nextSkin = (this.nextSkin + 1) % COLOURS;
    this.host.tell({ kind: 'placed', at });
  }

  private ropeEnd(end: Anchor, at: Vec): void {
    const world = this.host.world();
    if (!this.ropeWaiting() || !this.ropeStart) {
      this.ropeStart = end;
      this.host.tell({ kind: 'rope-start', at });
      return;
    }
    const first = this.ropeStart;
    this.ropeStart = null;
    if (world.addRope(first, end)) this.host.tell({ kind: 'roped', at });
    else if (world.full('rope')) this.host.tell({ kind: 'full', figures: false });
    else this.host.tell({ kind: 'rope-bad' });
  }
}
