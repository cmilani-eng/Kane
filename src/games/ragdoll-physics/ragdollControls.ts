/**
 * Ragdoll Physics — what a mouse or finger means. One rule covers every tool, so there is no
 * mode to switch: press on something to grab it (or, for a gadget, to move or turn it), and a
 * quick tap uses the chosen tool there. Pure, so the whole table is tested.
 *
 * Called by: ragdollHands.ts
 * Tested by: ragdollHands.test.ts
 */
import type { Pick } from './ragdollWorld';
import { isItem, type ItemId, type Tool } from './ragdollRules';

/** A press that moves less than this, and is over this soon, is a tap. */
export const TAP_PIXELS = 10;
export const TAP_MS = 320;

export const isTap = (pixelsMoved: number, ms: number): boolean => pixelsMoved <= TAP_PIXELS && ms <= TAP_MS;

/**
 * A button works when a press goes down on it and comes up on it. A finger that goes down in the
 * room (holding a dummy) and lifts over a button must not press it: Phaser reports every release
 * to whatever is underneath, wherever the press began.
 */
export function pressedTap(onTap: () => void): { down: () => void; up: () => void; cancel: () => void } {
  let armed = false;
  return {
    down: () => {
      armed = true;
    },
    up: () => {
      if (!armed) return;
      armed = false;
      onTap();
    },
    cancel: () => {
      armed = false;
    },
  };
}

/** What starts the moment the pointer goes down. */
export type PressPlan = 'grab' | 'move-gadget' | 'turn-gadget' | 'none';

export function planPress(tool: Tool, pick: Pick | null): PressPlan {
  if (!pick || tool === 'bin' || pick.kind === 'rope') return 'none';
  if (pick.kind === 'handle') return 'turn-gadget';
  return pick.entity.kind === 'thing' && pick.entity.body.isStatic ? 'move-gadget' : 'grab';
}

/** The objects a tap on empty space simply puts down. */
export const PLACEABLE = [
  'dummy',
  'ball',
  'crate',
  'trampoline',
  'fan',
  'weight',
  'spring',
  'ice',
  'conveyor',
  'magnet',
  'cannon',
  'plank',
  'domino',
  'bowling',
  'bumper',
  'spinner',
  'wrecker',
  'mat',
  'seesaw',
  'tornado',
  'portal',
] as const satisfies readonly ItemId[];
export type Placeable = (typeof PLACEABLE)[number];

const isPlaceable = (tool: Tool): tool is Placeable => (PLACEABLE as readonly string[]).includes(tool);

export type TapPlan =
  | 'remove'
  | 'place'
  | 'pop'
  | 'use-gadget'
  | 'tie-balloon'
  | 'strap-rocket'
  | 'loose-rocket'
  | 'rope-end'
  | 'boom'
  | 'need-target'
  | 'none';

export function planTap(tool: Tool, pick: Pick | null): TapPlan {
  if (tool === 'bin') return pick ? 'remove' : 'none';
  if (tool === 'boom') return 'boom';
  const target = pick?.kind === 'solid' ? pick.entity : null;
  if (tool === 'rope') return pick?.kind === 'rope' ? 'none' : 'rope-end';
  if (target?.kind === 'balloon') return 'pop';
  if (tool === 'balloon') return target && !(target.kind === 'thing' && target.body.isStatic) ? 'tie-balloon' : 'need-target';
  if (target?.kind === 'thing' && target.body.isStatic) return 'use-gadget';
  if (tool === 'rocket') return target ? 'strap-rocket' : 'loose-rocket';
  if (!pick && isItem(tool) && isPlaceable(tool)) return 'place';
  return 'none';
}
