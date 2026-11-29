/** Every drawing runs to the end, on a stand-in for the canvas. */
import { describe, expect, it } from 'vitest';
import { BALLOON_COLORS, LOOSE_SPRITES, SKINS, balloonSprite, dummyPart, ghostSprite, rocketSprite, type Sprite } from './ragdollArt';
import { PART_NAMES, PARTS, JOINTS, buildFigure } from './ragdollFigure';
import { GADGET_SPRITES, cannonStand, handleSprite, paintRoom } from './ragdollGadgetArt';
import { HUD_ICONS, TOOL_ICONS } from './ragdollIcons';
import { Matter } from './ragdollTestkit.testkit';
import { GADGET_IDS, LOOSE_IDS } from './ragdollThings';

/** Counts the calls made to it; any property may be set and any method called. */
function pretendCanvas(): { ctx: CanvasRenderingContext2D; calls: () => number } {
  let calls = 0;
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : () => {
            calls++;
            return gradient;
          },
    set: (target, name: string, value) => {
      target[name] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls: () => calls };
}

const draws = (sprite: Sprite): number => {
  const { ctx, calls } = pretendCanvas();
  sprite.paint(ctx);
  return calls();
};

describe('the art', () => {
  it('draws every part of a dummy in every colour, smiling or laughing', () => {
    for (let skin = 0; skin < SKINS.length; skin++) {
      for (const part of PART_NAMES) {
        const sprite = dummyPart(part, skin);
        expect(draws(sprite), part).toBeGreaterThan(3);
        // The picture has room for the whole part.
        expect(sprite.w).toBeGreaterThanOrEqual(PARTS[part].w);
        expect(sprite.h).toBeGreaterThanOrEqual(PARTS[part].h);
      }
      expect(draws(dummyPart('head', skin, 'whee'))).toBeGreaterThan(3);
      expect(draws(dummyPart('head', skin, 'out'))).toBeGreaterThan(3);
    }
  });

  it('draws every object, gadget and balloon', () => {
    expect(Object.keys(LOOSE_SPRITES).sort()).toEqual([...LOOSE_IDS].sort());
    expect(Object.keys(GADGET_SPRITES).sort()).toEqual([...GADGET_IDS].sort());
    const sprites = [...Object.values(LOOSE_SPRITES), ...Object.values(GADGET_SPRITES), cannonStand, handleSprite, rocketSprite];
    sprites.push(ghostSprite);
    for (let color = 0; color < BALLOON_COLORS.length; color++) sprites.push(balloonSprite(color));
    for (const sprite of sprites) expect(draws(sprite)).toBeGreaterThan(2);
  });

  it('draws every button picture and the lab', () => {
    for (const paint of [...Object.values(TOOL_ICONS), ...Object.values(HUD_ICONS)]) {
      const { ctx, calls } = pretendCanvas();
      paint(ctx);
      expect(calls()).toBeGreaterThan(1);
    }
    const { ctx, calls } = pretendCanvas();
    paintRoom(ctx, 800, 500, 484, 1);
    expect(calls()).toBeGreaterThan(20);
  });
});

describe('the dummy', () => {
  it('has eleven parts pinned by ten joints into one piece', () => {
    expect(PART_NAMES).toHaveLength(11);
    expect(JOINTS).toHaveLength(10);
    const joined = new Set<string>(['chest']);
    for (const joint of JOINTS) {
      expect(joined.has(joint.parent), joint.child).toBe(true);
      joined.add(joint.child);
      expect(joint.min).toBeLessThan(0);
      expect(joint.max).toBeGreaterThan(0);
    }
    expect(joined.size).toBe(11);
  });

  it('is built with its pins closed and its own parts passing through each other', () => {
    const figure = buildFigure(Matter, 200, 200);
    expect(new Set(figure.list.map((body) => body.collisionFilter.group)).size).toBe(1);
    expect(figure.list[0].collisionFilter.group).toBeLessThan(0);
    expect(buildFigure(Matter, 200, 200).list[0].collisionFilter.group).not.toBe(figure.list[0].collisionFilter.group);
    for (const joint of figure.joints) {
      expect(joint.parent.position.x + joint.onParent.x).toBeCloseTo(joint.child.position.x + joint.onChild.x, 6);
      expect(joint.parent.position.y + joint.onParent.y).toBeCloseTo(joint.child.position.y + joint.onChild.y, 6);
    }
  });
});
