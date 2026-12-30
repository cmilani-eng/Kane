/**
 * Horror Hub — the corridor after the last story, in Three.js: the factory's own walls going on for
 * ever, what is in the way, the three who are after you, and you, seen from behind once you run.
 * It only reads the chase; horrorChase.ts decides everything that happens.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { JUMP_TIME, type Item } from '../on-the-run/runRules';
import { paintedGuests, paintedMonster, realGuests, realMonster, type Guest, type Monster } from './horrorCast';
import { along, CUT, DOOR_IN, inScene, METRE, type Chase } from './horrorChase';
import { makeFactory } from './horrorFactory';
import { mesh } from './horrorHeads';
import { chunk, makeKit, pieces, ring, rod, type Kit } from './horrorKit';
import { CELL, STORIES } from './horrorRules';

/** One length of it, that comes round again and again: two cells wide, with something standing in every gap in the walls. */
const PIECE = ['###..###', '###..###', '##o..###', '###..###', '###..o##', '###..###', '###..###', '###..###', '##o..###', '###..###', '###..###', '###..o##', '###..###', '###..###', '##o..o##', '###..###', '###..###', '###..###', '###..o##', '###..###'];
const LONG = PIECE.length * CELL;
const MIDDLE = 4 * CELL;
/** How far apart the lanes are, in m. */
const LANE = 1.75;
const EYE = 1.6;
/** How high you jump, in m. */
const HOP = 0.8;
/** Where the camera hangs behind you, and further back on a screen that is taller than it is wide. */
const BACK = 2.7;
const BACK_UPRIGHT = 3.5;
const UP = 2.15;
/** Who comes in which lane. */
const WHO = ['static', 'watching', 'inside'] as const;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

/** Everybody in the chase. There is a lot of them to load, so they are sent for early. */
export interface Cast {
  readonly kit: Kit;
  readonly three: readonly Monster[];
  readonly you: Guest;
}

export async function castChase(): Promise<Cast> {
  const kit = makeKit();
  const [you, three] = await Promise.all([
    realGuests(1).catch(() => paintedGuests(1)),
    // Better in plain shapes than not at all.
    Promise.all(WHO.map((id) => realMonster(id, kit).catch(() => paintedMonster(id)))),
  ]);
  return { kit, three, you: you[0]! };
}

export interface Corridor {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** What you would see over your shoulder. */
  readonly mirror: THREE.PerspectiveCamera;
  /** Puts everything where it is now. `caught` is how long they have had you, in s. Returns how dark it is, 0..1. */
  pose(chase: Chase, time: number, caught: number, calm: boolean, upright: boolean): number;
  /** You: the mirror looks out of the back of your head. */
  readonly you: THREE.Object3D;
}

/** Too high to jump. */
function makeCrate(kit: Kit): THREE.Group {
  const p = pieces(kit, 21);
  for (const [w, h, y, turn] of [[1.3, 1.05, 0, 0.06], [1.02, 0.85, 1.05, -0.17]] as const) {
    p.box('wood', 0x7a5226, w, h, w * 0.86, 0, y, 0, turn);
    for (const up of [0.06, h - 0.16]) p.box('wood', 0x4a2f14, w + 0.05, 0.1, w * 0.86 + 0.05, 0, y + up, 0, turn);
    for (const s of [-1, 1]) p.put('wood', 0x4a2f14, chunk(0.1, h * 1.12, 0.03), Math.sin(turn) * w * 0.44, y + h / 2, w * 0.44, 0, turn, s * 0.78);
  }
  return p.done();
}

/** Low enough to jump, and painted so that you see it coming. */
function makeBarrier(kit: Kit): THREE.Group {
  const p = pieces(kit, 22);
  for (let i = 0; i < 6; i++) p.box('dull', i % 2 ? 0x15130f : 0xffb400, 0.26, 0.2, 0.09, -0.65 + i * 0.26, 0.34, 0);
  p.put('metal', 0x6a6c6e, rod(0.03, 1.56, 10), 0, 0.2, 0, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    p.box('metal', 0x55585c, 0.07, 0.56, 0.07, s * 0.7, 0, 0);
    p.box('metal', 0x55585c, 0.1, 0.05, 0.5, s * 0.7, 0, 0);
    p.put('gloss', 0xff5a1f, ring(0.04, 0.022, 16, 8), s * 0.7, 0.6, 0.01);
  }
  return p.done();
}

export async function makeCorridor({ kit, three, you }: Cast, reflections: THREE.Texture | null, beam: THREE.Texture | null): Promise<Corridor> {
  const factory = await makeFactory({ ...STORIES[3]!, map: PIECE });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030302);
  scene.fog = new THREE.FogExp2(0x030302, 0.058);
  scene.environment = reflections;
  // Two lengths, and the one behind you goes to the front.
  const [here, next] = [factory.root, factory.root.clone()];
  here.position.x = next.position.x = -MIDDLE;
  scene.add(here, next);

  // The door, in a wall of steel, with the only green light in the building.
  const end = new THREE.Group();
  end.position.z = -DOOR_IN - 0.9;
  const shine = new THREE.PointLight(0x33ff77, 16, 16, 1.3);
  shine.position.set(0, 2.3, 2.2);
  end.add(factory.door, mesh(new THREE.PlaneGeometry(CELL * 2, 3), factory.metal, 0, 1.5, -0.06), mesh(new THREE.BoxGeometry(0.7, 0.2, 0.12), new THREE.MeshBasicMaterial({ color: 0x33ff77 }), 0, 2.72, 0.05), shine);
  scene.add(end);

  /** As many of each as are ever in sight at once. */
  const stock = { crate: makeCrate(kit), barrier: makeBarrier(kit) };
  const free = (Object.keys(stock) as (keyof typeof stock)[]).flatMap((kind) =>
    Array.from({ length: 16 }, () => {
      const thing = stock[kind].clone();
      thing.visible = false;
      scene.add(thing);
      return { kind, thing };
    }),
  );
  const placed = new Map<Item, (typeof free)[number]>();
  const putAway = (item: Item): void => {
    const one = placed.get(item)!;
    one.thing.visible = false;
    free.push(one);
    placed.delete(item);
  };

  for (const { group } of three) scene.add(group);
  scene.add(you.group);

  const ambient = new THREE.HemisphereLight(0x8b98a2, 0x1a1410, 1);
  const torch = new THREE.SpotLight(0xffe0c0, 0, 30, 0.66, 0.7, 1.1);
  torch.castShadow = true;
  torch.shadow.mapSize.setScalar(1024);
  torch.shadow.camera.near = 0.2;
  Object.assign(torch.shadow, { bias: -0.0006, normalBias: 0.012 });
  torch.map = beam;
  const lamp = new THREE.PointLight(0xffb870, 0, 11, 1.6);
  /** From below and in front of them, so the shadows on their faces run the wrong way. */
  const under = new THREE.PointLight(0xff6a40, 0, 9, 1.3);
  scene.add(ambient, torch, torch.target, lamp, under);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
  camera.rotation.order = 'YXZ';
  const mirror = new THREE.PerspectiveCamera(48, 2.4, 0.05, 40);
  mirror.rotation.set(-0.12, Math.PI, 0, 'YXZ');

  /** The chase that is being shown, how many lives it had a frame ago, and when you last fell over something. */
  let shown: Chase | null = null;
  let [x, last, lives, hitAt] = [0, 0, 3, -9];
  const eyes = new THREE.Vector3();
  const from = new THREE.Vector3();

  return {
    scene,
    camera,
    mirror,
    you: you.group,
    pose(chase, time, caught, calm, upright) {
      const { run } = chase;
      if (shown !== chase) {
        shown = chase;
        [x, lives, hitAt] = [0, 3, -9];
        for (const item of [...placed.keys()]) putAway(item);
      }
      const dt = clamp(time - last, 0, 0.1);
      last = time;
      if (run.lives < lives) [lives, hitAt] = [run.lives, time];
      const at = along(chase);
      const talking = inScene(chase);
      const since = chase.time - CUT.run;
      const taken = chase.outcome === 'caught';
      const hop = run.jump > 0 ? Math.sin((1 - run.jump / JUMP_TIME) * Math.PI) * HOP : 0;
      x = damp(x, (run.lane - 1) * LANE, 14, dt);
      const n = Math.round(at / LONG);
      here.position.z = -n * LONG;
      next.position.z = -(n + 1) * LONG;

      // What is in the way stays where it is put, until you break it or the three of them do.
      for (const item of run.items) {
        if (placed.has(item)) continue;
        const i = free.findIndex(({ kind }) => kind === item.kind);
        if (i < 0) continue;
        const [one] = free.splice(i, 1);
        one!.thing.position.set((item.lane - 1) * LANE, 0, -at - item.z * METRE);
        one!.thing.visible = true;
        placed.set(item, one!);
      }
      for (const [item, { thing }] of [...placed]) {
        const passed = thing.position.z + at;
        const broken = passed < 1 && !run.items.includes(item);
        if (broken || passed > chase.behind - 0.5) putAway(item);
      }

      // Round to look at them, and away again. Someone who wants less movement is not swung round: it goes dark for a moment.
      let shut = chase.time < CUT.light ? 1 : 1 - smoothstep(chase.time, CUT.light, CUT.light + 1);
      const swing = (when: number, start: number, long: number): number => {
        if (!calm) return smoothstep(when, start, start + long);
        shut = Math.max(shut, 1 - Math.abs(when - start - long / 2) / 0.22);
        return Number(when > start + long / 2);
      };
      const round = taken ? swing(caught, 0, 0.3) : talking ? swing(chase.time, CUT.turn, 0.8) : 1 - swing(since, 0, 0.35);
      const back = talking || taken ? 0 : smoothstep(since, 0.1, 0.9);
      const strolls = talking && chase.time < CUT.whisper;
      const bob = calm ? 0 : Math.sin(time * (strolls ? 6 : 15)) * (strolls ? 0.02 : 0.03);
      const far = upright ? BACK_UPRIGHT : BACK;
      const shake = calm ? 0 : Math.exp(-(time - hitAt) * 5) + (taken ? Math.exp(-Math.max(0, caught - 0.4) * 3) * Number(caught > 0.4) : 0);
      eyes.set(x, EYE + hop, -at);
      camera.position.set(lerp(x, x * 0.72, back) + Math.sin(time * 37) * 0.07 * shake, lerp(eyes.y, UP + hop * 0.3, back) + bob * (1 - back * 0.6) + Math.sin(time * 43) * 0.08 * shake, -at + far * back);
      camera.rotation.set(lerp(0.24 * Number(taken) * round, -0.2, back), Math.PI * round, Math.sin(time * 29) * 0.05 * shake);
      mirror.position.set(x * 0.5, 1.75, -at + 0.2);

      // You, once there is somebody to see.
      you.group.visible = back > 0.45;
      you.group.position.set(x, hop, -at);
      you.group.rotation.set(-0.12 - 0.35 * Math.exp(-(time - hitAt) * 4), Math.PI, 0, 'YXZ');
      you.animate(time, true, false, false, true);

      const charges = !talking || chase.time > CUT.charge;
      three.forEach((one, i) => {
        // They have you: all round you, and the one in the middle nearest.
        const close = taken ? smoothstep(caught, 0.1, 0.4) : 0;
        const aside = (i - 1) * lerp(LANE, 0.95, close) + (charges && !taken ? Math.sin(time * 2.1 + i * 2) * 0.16 : 0);
        const away = lerp(chase.behind + [0.5, 0, 0.7][i]!, [1.75, 1.8, 1.6][i]! - 0.25 * smoothstep(caught, 0.4, 1), close);
        one.group.visible = chase.time > CUT.whisper;
        one.group.position.set(lerp(0, x, close) + aside, 0, -at + away);
        one.group.rotation.y = Math.atan2(x - one.group.position.x, -at - one.group.position.z);
        one.animate(time, { walking: charges && !taken, brain: 'hunter', rage: taken ? 1 : charges ? 0.9 : 0.3, to: eyes, bare: true, open: taken && i === 1 ? smoothstep(caught, 0.3, 0.6) : undefined });
      });

      // While it is over, it is nearly bright. Then every lamp goes out at once.
      const well = chase.time < CUT.whisper;
      const lit = talking && !well ? smoothstep(chase.time, CUT.turn, CUT.turn + 0.9) : 1;
      const power = well ? 0.95 : talking ? 0.03 : 0.5 + (calm ? 0 : 0.12 * Math.sin(time * 5.3) * Math.sin(time * 1.9));
      ambient.intensity = well ? 2.6 : talking || taken ? 1.3 * lit : 2.6;
      scene.environmentIntensity = 0.5 * (well ? 1 : Math.max(0.15, lit));
      // The one lamp that is left hangs behind them, so that you see what they are before you see their faces.
      const behindThem = talking && !well;
      lamp.position.set(behindThem ? 0 : -CELL / 2, 2.4, behindThem ? -at + chase.behind + 1.6 : -at - 3);
      lamp.intensity = behindThem ? 45 * lit : 17 * power;
      torch.intensity = well ? 26 : 68 * lit * (taken ? 0.4 : talking ? 2.2 : 1.3);
      // In your hand: where you look while you stand, and ahead of you while you run.
      from.set(x + 0.22, 1.42 + hop, -at - (round > 0.5 ? -0.1 : 0.35));
      torch.position.copy(from);
      torch.target.position.set(x * 0.8, 1.1, -at + (round > 0.5 ? 8 : -8));
      under.position.set(0, 0.55, -at + Math.max(0.35, chase.behind - 1.6));
      under.intensity = well ? 0 : talking ? 16 * lit : 11;
      // Kept off the way ahead while you run.
      under.distance = talking ? 12 : 5.5;
      factory.animate(time, from.copy(camera.position).sub(here.position), power, clamp(torch.intensity / 68, 0, 1));
      // Then nothing.
      return Math.max(clamp(shut, 0, 1), taken ? smoothstep(caught, 1.35, 1.55) : 0);
    },
  };
}
