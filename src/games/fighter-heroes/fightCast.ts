/**
 * Fighter Heroes — what the fourteen fighters look like and how they move. The body, face and joints are
 * Movie Animator's cartoon figure, and the dragon is its Dragon star; this file gives each fighter an outfit, a head of flame, wave,
 * stone or stars, and a pose for every state a fight can put them in.
 *
 * Called by: ./fightWorld.ts
 */
import * as THREE from 'three';
import { HEAD_R, OUTFITS, lined, makeFigure, mesh, partsFor, setJoints, toon, type Outfit, type Pose3d } from '../movie-animator/movieCast3d';
import { CARRY_TIME, FIGHTERS, MOVES, NOVA_DELAY, SCARE_DELAY, SPECIALS, type Fighter, type FighterId } from './fightRules';

/** The bright colour of each fighter: their buttons, bars, sparks and specials. */
export const COLORS: Record<FighterId, number> = {
  fire: 0xff6a2b,
  water: 0x35b6ff,
  giant: 0xd9a441,
  earth: 0x7ec850,
  nebula: 0xc07bff,
  zombie: 0xc6e81f,
  dragon: 0x2fd6a0,
  kungfu: 0xffd23f,
  mouse: 0xffb3a7,
  ghost: 0xb9d4ff,
  spartan: 0xd8392b,
  blackhole: 0xff2d6f,
  mirror: 0xd8fbff,
  copycat: 0xff9fe0,
};

export const SIZE: Record<FighterId, number> = { fire: 1, water: 1, giant: 1.28, earth: 1.06, nebula: 1, zombie: 1.05, dragon: 1.1, kungfu: 1.02, mouse: 0.5, ghost: 1.05, spartan: 1.12, blackhole: 1.12, mirror: 1.06, copycat: 1.06 };

const LOOKS: Record<FighterId, Outfit> = {
  fire: { skin: 0xffa45c, shirt: 0xd9301a, trim: 0xffd23f, pants: 0x5a1414, shoes: 0xffb020, hair: 0xc02a10, wide: 1.05, deep: 1, limb: 1.05, tall: 1 },
  water: { skin: 0x9fe3ff, shirt: 0x1f7ae0, trim: 0xe4fbff, pants: 0x0f3f96, shoes: 0x35e0d0, hair: 0x1258c4, wide: 0.95, deep: 0.95, limb: 0.95, tall: 1 },
  giant: { skin: 0xe0a070, shirt: 0x8a5a2b, trim: 0xe8c46a, pants: 0x5b4632, shoes: 0x3b2a1c, hair: 0xb5481f, wide: 1.5, deep: 1.45, limb: 1.5, tall: 1 },
  earth: { skin: 0xa98a62, shirt: 0x5d7d3a, trim: 0x8b8f94, pants: 0x4b3a28, shoes: 0x6d7278, hair: 0x4b3a28, wide: 1.3, deep: 1.2, limb: 1.25, tall: 0.98 },
  nebula: { skin: 0xb58cff, shirt: 0x241656, trim: 0xff7af0, pants: 0x150c38, shoes: 0x7be0ff, hair: 0x5a2fd0, wide: 0.92, deep: 0.92, limb: 0.92, tall: 1.05 },
  zombie: { skin: 0x93b86a, shirt: 0x6a4c93, trim: 0x4a3b2f, pants: 0x4d5a75, shoes: 0x3a3230, hair: 0x2c2a33, wide: 1.1, deep: 1, limb: 1.05, tall: 1 },
  dragon: { ...OUTFITS.dragon, claws: true },
  kungfu: { skin: 0xe8b48c, shirt: 0xfaf6ea, trim: 0x1b1b22, pants: 0xfaf6ea, shoes: 0x1b1b22, hair: 0x16121a, wide: 1.05, deep: 0.95, limb: 1.05, tall: 1.02 },
  mouse: { skin: 0xa79f99, shirt: 0x2f8f6b, trim: 0xffe08a, pants: 0x7a5234, shoes: 0xffb3a7, hair: 0x6b6460, wide: 1, deep: 1, limb: 1, tall: 0.95, muzzle: 0.17 },
  ghost: { skin: 0xf4f8ff, shirt: 0xe3ecff, trim: 0xb9d4ff, pants: 0xe3ecff, shoes: 0xb9d4ff, hair: 0x6a7fb5, wide: 1.05, deep: 1, limb: 1.05, tall: 1 },
  spartan: { skin: 0xd99a6c, shirt: 0xb5793a, trim: 0xe8b85a, pants: 0x9c1c1c, shoes: 0x6b4226, hair: 0xc4202a, wide: 1.25, deep: 1.15, limb: 1.25, tall: 1.02 },
  blackhole: { skin: 0x2a1238, shirt: 0x0b0612, trim: 0xff2d6f, pants: 0x0b0612, shoes: 0xff2d6f, hair: 0xffb35c, wide: 1.2, deep: 1.1, limb: 1.15, tall: 1.03 },
  copycat: { skin: 0xf3a0dc, shirt: 0x5b3a9e, trim: 0xffd23f, pants: 0x3c2670, shoes: 0xffd9f2, hair: 0x7a3fb0, wide: 1.05, deep: 1, limb: 1.05, tall: 1 },
  mirror: { skin: 0xdcecf7, shirt: 0xa9c0d6, trim: 0xffffff, pants: 0x8aa3bd, shoes: 0xe9c46a, hair: 0xcff4ff, wide: 1.05, deep: 1, limb: 1.05, tall: 1.02 },
};

/** A part that keeps moving by itself: `flicker` stretches up and down, `orbit` turns, `flap` beats to one side. */
interface Live {
  readonly part: THREE.Object3D;
  readonly flicker?: number;
  readonly orbit?: number;
  readonly flap?: 1 | -1;
}

/** A flame: a bright cone inside a darker one. */
function flame(height: number, live: Live[], phase: number): THREE.Group {
  const g = new THREE.Group();
  const outer = new THREE.ConeGeometry(height * 0.32, height, 8).translate(0, height / 2, 0);
  const inner = new THREE.ConeGeometry(height * 0.18, height * 0.7, 8).translate(0, height * 0.36, height * 0.12);
  g.add(new THREE.Mesh(outer, new THREE.MeshBasicMaterial({ color: 0xff6a1f })));
  g.add(new THREE.Mesh(inner, new THREE.MeshBasicMaterial({ color: 0xffe066 })));
  live.push({ part: g, flicker: phase });
  return g;
}

/** The glowing rings of matter that fall into a black hole, with sparks riding round them. */
export function whirl(r: number, live: Live[]): THREE.Group {
  const turning = new THREE.Group();
  for (const [far, thick, color] of [[1, 0.09, 0xff2d6f], [1.18, 0.05, 0xffb35c], [0.86, 0.035, 0xfff1d6]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * far, r * thick, 6, 44).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
    ring.scale.y = 0.4;
    turning.add(ring);
  }
  for (let i = 0; i < 6; i++) {
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(r * (i % 2 ? 0.08 : 0.12)), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xfff1d6 : 0xffb35c }));
    spark.position.set(Math.cos(i * 1.05) * r * 1.3, 0, Math.sin(i * 1.05) * r * 1.3);
    turning.add(spark);
  }
  live.push({ part: turning, orbit: 2.4 });
  const tilted = new THREE.Group();
  tilted.add(turning);
  return tilted;
}

/** The black hole between the hands, seen only while it sucks the other fighter in. */
function makeMouth(live: Live[]): THREE.Group {
  const mouth = new THREE.Group();
  mouth.name = 'mouth';
  mouth.visible = false;
  mouth.position.set(0, 1.3, 0.95);
  const disc = whirl(0.5, live);
  disc.rotation.set(0.9, 0, 0.5);
  mouth.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), new THREE.MeshBasicMaterial({ color: 0x05020c })), disc);
  return mouth;
}

/** A spear held in the fist, its point the way the forearm goes: up while on guard, forward in a thrust. */
function makeSpear(shaft: number, point: number): THREE.Group {
  const g = new THREE.Group();
  g.add(lined(mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.9, 8), toon(shaft), 0, -0.5, 0)));
  const tip = lined(mesh(new THREE.ConeGeometry(0.085, 0.36, 4), toon(point), 0, -1.6, 0));
  tip.rotation.x = Math.PI;
  tip.scale.z = 0.45;
  g.add(tip, mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), toon(0x9c1c1c), 0, -1.4, 0));
  g.name = 'spear';
  return g;
}

const rock = (r: number, color: number): THREE.Mesh => lined(mesh(new THREE.DodecahedronGeometry(r), toon(color)));

function hairFor(id: FighterId, live: Live[]): THREE.Object3D[] {
  const r = HEAD_R;
  const { hair, trim } = LOOKS[id];
  switch (id) {
    case 'fire':
      return [-1, -0.5, 0, 0.5, 1].flatMap((side, i) =>
        [0.05, -0.75].map((back, row) => {
          const f = flame(0.46 - Math.abs(side) * 0.14 - row * 0.06, live, i * 1.7 + row);
          f.position.set(side * r * 0.72, r * (0.82 - Math.abs(side) * 0.32 + row * -0.1), back * r * 0.8);
          f.rotation.set(-0.15 - row * 0.45, 0, -side * 0.45);
          return f;
        }),
      );
    case 'water': {
      // A breaking wave, curling forward over the brow.
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < 7; i++) {
        const a = -0.95 + i * 0.32;
        const drop = mesh(new THREE.SphereGeometry(0.13 + Math.sin((i / 6) * Math.PI) * 0.07, 16, 12), toon(i > 4 ? 0x7fd4ff : hair), 0, Math.cos(a) * (r + 0.08), Math.sin(a) * (r + 0.05));
        drop.scale.set(1.7, 1, 1);
        out.push(drop);
      }
      for (const side of [-1, 0, 1]) out.push(mesh(new THREE.SphereGeometry(0.075, 12, 10), toon(trim), side * 0.14, r * 0.98, r * 0.92));
      return out;
    }
    case 'giant': {
      // A horned helmet and a great beard.
      const metal = toon(0x9aa3b5);
      const dome = lined(mesh(new THREE.SphereGeometry(r * 1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), metal, 0, r * 0.1, 0));
      const rim = mesh(new THREE.TorusGeometry(r * 1.07, 0.04, 8, 28), toon(trim), 0, r * 0.42, 0);
      rim.rotation.x = Math.PI / 2;
      const horns = [-1, 1].map((side) => {
        const horn = lined(mesh(new THREE.ConeGeometry(0.09, 0.36, 10), toon(0xfff3d6), side * r * 1.25, r * 0.95, 0));
        horn.rotation.z = -side * 0.75;
        return horn;
      });
      const beard = [-0.2, -0.1, 0, 0.1, 0.2].map((x) => {
        const lock = mesh(new THREE.ConeGeometry(0.1, 0.36 - Math.abs(x) * 0.6, 8), toon(hair), x, -r * 0.92, r * 0.72);
        lock.rotation.x = Math.PI;
        return lock;
      });
      return [dome, rim, ...horns, ...beard];
    }
    case 'earth': {
      // Boulders for hair, with a sprout on top.
      const stones = [
        [0, 0.33, -0.04, 0.2],
        [-0.2, 0.25, 0.02, 0.15],
        [0.21, 0.24, -0.02, 0.16],
        [0, 0.12, -0.27, 0.2],
        [-0.22, 0.08, -0.18, 0.14],
        [0.22, 0.08, -0.18, 0.14],
      ].map(([x, y, z, size], i) => {
        const stone = rock(size, i % 2 ? 0x7c7f85 : 0x8d8378);
        stone.position.set(x, y, z);
        stone.rotation.set(i, i * 2, 0);
        return stone;
      });
      const leaves = [-1, 1].map((side) => {
        const leaf = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0x6fd13c), side * 0.09, 0.6, -0.04);
        leaf.scale.set(1.2, 0.35, 0.7);
        leaf.rotation.z = side * 0.6;
        return leaf;
      });
      return [...stones, ...leaves, mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.14, 6), toon(0x4f8f2a), 0, 0.54, -0.04)];
    }
    case 'nebula': {
      // A swept-back cap of night with a ring of stars turning round it.
      const cap = mesh(new THREE.SphereGeometry(r * 1.08, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(hair), 0, r * 0.1, -0.03);
      cap.rotation.x = -0.35;
      const tail = mesh(new THREE.ConeGeometry(0.15, 0.55, 10), toon(hair), 0, r * 0.75, -r * 1.05);
      tail.rotation.x = -2;
      const ring = new THREE.Group();
      ring.position.y = r * 0.55;
      ring.rotation.set(0.35, 0, 0.2);
      const turning = new THREE.Group();
      turning.add(new THREE.Mesh(new THREE.TorusGeometry(r * 1.6, 0.018, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7af0 })));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(i % 2 ? 0.05 : 0.075), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x7be0ff : 0xfff2a8 }));
        star.position.set(Math.cos(a) * r * 1.6, 0, Math.sin(a) * r * 1.6);
        turning.add(star);
      }
      ring.add(turning);
      live.push({ part: turning, orbit: 1.6 });
      return [cap, tail, ring];
    }
    case 'zombie': {
      // Tufts of hair with bald patches between, dark rings round the eyes, a stitched scar and one tooth.
      const tufts = [[-0.22, 0.27, 0.02, 0.6], [-0.06, 0.34, 0.1, 0.15], [0.1, 0.34, -0.05, -0.2], [0.24, 0.24, -0.08, -0.7], [-0.1, 0.27, -0.2, 0.3], [0.1, 0.2, -0.27, -0.3]].map(([x, y, z, lean]) => {
        const tuft = mesh(new THREE.ConeGeometry(0.075, 0.24, 7), toon(hair), x, y, z);
        tuft.rotation.set(z * 2, 0, lean);
        return tuft;
      });
      const rings = [-1, 1].map((side) => {
        const ring = mesh(new THREE.SphereGeometry(0.145, 16, 10), toon(0x4f6b3c), side * 0.14, 0.035, r * 0.78);
        ring.scale.set(1, 1.1, 0.5);
        return ring;
      });
      const scar = new THREE.Group();
      scar.add(mesh(new THREE.BoxGeometry(0.2, 0.018, 0.02), toon(0x3c2f2f)));
      for (const x of [-0.07, 0, 0.07]) scar.add(mesh(new THREE.BoxGeometry(0.016, 0.075, 0.02), toon(0x3c2f2f), x));
      scar.position.set(0.1, r * 0.8, r * 0.62);
      scar.rotation.set(-0.85, 0.15, -0.25);
      return [...tufts, ...rings, scar, mesh(new THREE.BoxGeometry(0.045, 0.055, 0.02), toon(0xfff6d8), 0.045, -0.165, r * 0.94)];
    }
    case 'dragon':
      return partsFor('dragon', LOOKS.dragon)[0];
    case 'kungfu': {
      // Short black hair, and a red headband with its two loose ends.
      const cap = mesh(new THREE.SphereGeometry(r * 1.07, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.48), toon(hair), 0, r * 0.1, -0.03);
      cap.rotation.x = -0.3;
      const band = mesh(new THREE.TorusGeometry(r * 1.05, 0.045, 8, 28), toon(0xe23d4a), 0, r * 0.4, 0);
      band.rotation.x = Math.PI / 2;
      const tails = [-1, 1].map((side) => {
        const tail = new THREE.Group();
        tail.add(mesh(new THREE.BoxGeometry(0.07, 0.42, 0.02).translate(0, -0.21, 0), toon(0xe23d4a)));
        tail.position.set(side * 0.06, r * 0.4, -r * 1.05);
        tail.rotation.set(0.7, 0, side * 0.25);
        return tail;
      });
      return [cap, band, ...tails];
    }
    case 'ghost': {
      // A smooth sheet of a head that ends in a curl, and cool shadows round the eyes.
      const curl = [[0, 0.3, -0.04, 0.17], [0.03, 0.43, -0.08, 0.12], [0.1, 0.52, -0.1, 0.08], [0.17, 0.53, -0.1, 0.05]].map(([x, y, z, size]) =>
        mesh(new THREE.SphereGeometry(size, 14, 10), toon(LOOKS.ghost.skin), x, y, z),
      );
      const rings = [-1, 1].map((side) => {
        const ring = mesh(new THREE.SphereGeometry(0.14, 16, 10), toon(0x9db4e6), side * 0.14, 0.035, r * 0.78);
        ring.scale.set(1, 1.15, 0.5);
        return ring;
      });
      return [...curl, ...rings];
    }
    case 'blackhole': {
      // The rings turn round the head, and light bends over the top of it.
      const disc = whirl(r * 1.5, live);
      disc.rotation.set(0.3, 0, -0.25);
      disc.position.y = r * 0.35;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.03, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffb35c }));
      halo.position.set(0, r * 0.1, -0.12);
      return [disc, halo];
    }
    case 'spartan': {
      // A bronze helmet with cheek and nose guards, and a red crest from front to back.
      const bronze = toon(0xd99a3d);
      const dome = lined(mesh(new THREE.SphereGeometry(r * 1.12, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.44), bronze, 0, r * 0.06, -0.01));
      const nape = mesh(new THREE.SphereGeometry(r * 1.11, 24, 14, Math.PI, Math.PI, 0, Math.PI * 0.72), bronze, 0, r * 0.04, -0.01);
      nape.rotation.y = Math.PI;
      const cheeks = [-1, 1].map((side) => {
        const cheek = lined(mesh(new THREE.BoxGeometry(0.05, 0.34, 0.2), bronze, side * r * 0.97, -r * 0.3, r * 0.42));
        cheek.rotation.y = side * 0.5;
        return cheek;
      });
      const nose = lined(mesh(new THREE.BoxGeometry(0.055, 0.2, 0.04), bronze, 0, r * 0.16, r * 1.08));
      const crest = [-1.1, -0.75, -0.4, -0.05, 0.3, 0.65, 1].map((a) => {
        const plume = lined(mesh(new THREE.BoxGeometry(0.09, 0.26, 0.16), toon(hair), 0, Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45));
        plume.rotation.x = a;
        return plume;
      });
      return [dome, nape, ...cheeks, nose, ...crest];
    }
    case 'mirror': {
      // A crown of broken glass, each piece with one bright face.
      return [-1, -0.6, -0.2, 0.2, 0.6, 1].flatMap((side, i) =>
        [0.25, -0.55].map((back, row) => {
          const shard = lined(mesh(new THREE.ConeGeometry(0.11, 0.5 - Math.abs(side) * 0.16 + ((i + row) % 2) * 0.1, 4), toon((i + row) % 2 ? 0xffffff : hair)));
          shard.scale.z = 0.45;
          shard.position.set(side * r * 0.8, r * (1 - Math.abs(side) * 0.35), back * r);
          shard.rotation.set(-0.1 - row * 0.5, side, -side * 0.5);
          return shard;
        }),
      );
    }
    case 'mouse': {
      // Big round ears, a snout with whiskers and a pink nose, and two front teeth.
      const parts: THREE.Object3D[] = [];
      for (const side of [-1, 1]) {
        const ear = lined(mesh(new THREE.SphereGeometry(0.25, 20, 14), toon(LOOKS.mouse.skin), side * r * 0.95, r * 0.95, -0.04));
        const inner = mesh(new THREE.SphereGeometry(0.17, 18, 12), toon(0xffb3a7), side * r * 0.95, r * 0.95, 0.01);
        ear.scale.z = inner.scale.z = 0.3;
        parts.push(ear, inner, mesh(new THREE.BoxGeometry(0.045, 0.09, 0.02), toon(0xffffff), side * 0.026, -r * 0.62, r * 1.18));
        for (const lean of [-0.12, 0.12]) {
          const whisker = mesh(new THREE.BoxGeometry(0.24, 0.012, 0.012), toon(0x2b2624), side * 0.24, -r * 0.2 + lean * 0.3, r * 1.12);
          whisker.rotation.set(0, side * 0.4, side * lean * 2);
          parts.push(whisker);
        }
      }
      const snout = lined(mesh(new THREE.SphereGeometry(0.17, 20, 14), toon(0xd9d2cc), 0, -0.08, r * 0.86));
      snout.scale.set(1, 0.72, 1.15);
      return [...parts, snout, mesh(new THREE.SphereGeometry(0.05, 12, 10), toon(0xff6f86), 0, -0.02, r * 1.43)];
    }
    case 'copycat': {
      // Ears, a black mask, a pale muzzle with a nose and whiskers, and stripes over the top.
      const parts: THREE.Object3D[] = [];
      for (const side of [-1, 1]) {
        const ear = lined(mesh(new THREE.ConeGeometry(0.14, 0.3, 4), toon(LOOKS.copycat.skin), side * r * 0.62, r * 1.08, 0));
        ear.rotation.set(0, Math.PI / 4, side * -0.3);
        const inner = mesh(new THREE.ConeGeometry(0.07, 0.18, 4), toon(hair), side * r * 0.62, r * 1.06, 0.07);
        inner.rotation.copy(ear.rotation);
        const cheek = mesh(new THREE.SphereGeometry(0.085, 14, 10), toon(0xffe6f7), side * 0.06, -r * 0.33, r * 0.9);
        parts.push(ear, inner, cheek);
        for (const lean of [-0.12, 0.12]) {
          const whisker = mesh(new THREE.BoxGeometry(0.2, 0.012, 0.012), toon(0xffffff), side * 0.22, -r * 0.3 + lean * 0.3, r * 0.92);
          whisker.rotation.set(0, side * 0.5, side * lean * 2);
          parts.push(whisker);
        }
      }
      for (const a of [-0.55, -0.15, 0.25]) {
        const stripe = mesh(new THREE.TorusGeometry(r * 1.01, 0.026, 6, 20, Math.PI * 0.5), toon(hair));
        stripe.rotation.set(a, 0, Math.PI * 0.25);
        parts.push(stripe);
      }
      const mask = mesh(new THREE.SphereGeometry(r * 1.02, 28, 8, 0, Math.PI * 2, Math.PI * 0.39, Math.PI * 0.15), toon(0x1b1230));
      return [...parts, mask, mesh(new THREE.SphereGeometry(0.035, 10, 8), toon(0xff4f8b), 0, -r * 0.2, r * 1.13)];
    }
  }
}

/** Shoulder stones, fists of fire and the like, hung on the figure's joints. */
function dress(id: FighterId, body: THREE.Group, live: Live[]): void {
  const joint = (name: string): THREE.Object3D => body.getObjectByName(name) ?? body;
  const { wide, limb } = LOOKS[id];
  const fist = -0.3 - 0.085 * limb * 0.6;
  // Brows down in the middle: they mean it.
  for (const part of joint('head').children) if (part.name === 'brow') part.rotation.z = Math.sign(part.position.x) * 0.38;
  for (const side of ['L', 'R'] as const) {
    if (id === 'fire') {
      const f = flame(0.44, live, side === 'L' ? 3 : 5);
      f.position.y = fist;
      f.rotation.x = Math.PI;
      joint(`elbow${side}`).add(f);
    } else if (id === 'water') {
      const cuff = mesh(new THREE.TorusGeometry(0.12, 0.045, 8, 18), toon(0xe4fbff), 0, -0.2, 0);
      cuff.rotation.x = Math.PI / 2;
      joint(`elbow${side}`).add(cuff);
    } else if (id === 'giant') {
      const cuff = mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.18, 14), toon(0x9aa3b5), 0, -0.14, 0);
      joint(`elbow${side}`).add(cuff);
      const pad = lined(mesh(new THREE.SphereGeometry(0.21, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x9aa3b5), 0, 0.02, 0));
      joint(`arm${side}`).add(pad);
    } else if (id === 'earth') {
      const pad = rock(0.2, 0x7c7f85);
      pad.position.y = 0.06;
      const glove = rock(0.18, 0x8d8378);
      glove.position.y = fist;
      joint(`arm${side}`).add(pad);
      joint(`elbow${side}`).add(glove);
    } else if (id === 'nebula') {
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshBasicMaterial({ color: 0xff7af0, wireframe: true }));
      orb.position.y = fist;
      live.push({ part: orb, orbit: side === 'L' ? 3 : -3 });
      joint(`elbow${side}`).add(orb);
    } else if (id === 'zombie') {
      // Sleeves torn to rags, and a dirty bandage on one arm.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const rag = mesh(new THREE.ConeGeometry(0.05, 0.16 + (i % 2) * 0.07, 4), toon(LOOKS.zombie.shirt), Math.sin(a) * 0.09, -0.07, Math.cos(a) * 0.09);
        rag.rotation.x = Math.PI;
        joint(`elbow${side}`).add(rag);
      }
      if (side === 'L') joint('elbowL').add(mesh(new THREE.CylinderGeometry(0.108, 0.104, 0.12, 12), toon(0xe6dfc8), 0, -0.22, 0));
    } else if (id === 'dragon') {
      live.push({ part: joint(`wing${side}`), flap: side === 'L' ? -1 : 1 });
    } else if (id === 'ghost') {
      joint(`leg${side}`).visible = false;
    } else if (id === 'blackhole') {
      const ring = whirl(0.2, live);
      ring.position.y = fist;
      joint(`elbow${side}`).add(ring);
    } else if (id === 'spartan') {
      const guard = mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.2, 14), toon(0xd99a3d), 0, -0.14, 0);
      joint(`elbow${side}`).add(guard);
      // L and R are as seen from the front, so L is the right hand.
      if (side === 'L') {
        const spear = makeSpear(0x8a5a2b, 0xdfe6ee);
        spear.position.y = fist;
        joint('elbowL').add(spear);
        continue;
      }
      // A round shield with the red lambda of Sparta.
      const shield = new THREE.Group();
      shield.add(lined(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 28).rotateZ(Math.PI / 2), toon(0xd99a3d))));
      for (const lean of [-1, 1]) {
        const bar = mesh(new THREE.BoxGeometry(0.02, 0.36, 0.07), toon(0xb01c1c), 0.03, 0, lean * 0.08);
        bar.rotation.x = lean * 0.42;
        shield.add(bar);
      }
      shield.position.set(0.16, -0.2, 0);
      joint('elbowR').add(shield);
    } else if (id === 'mirror' || id === 'copycat') {
      const cuff = mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 18), toon(0xe9c46a), 0, -0.2, 0);
      cuff.rotation.x = Math.PI / 2;
      joint(`elbow${side}`).add(cuff);
      if (side === 'R') continue;
      // A glass one, seen only while they borrow the Spartan's stab.
      const spear = makeSpear(0xcff4ff, 0xffffff);
      spear.position.y = fist;
      spear.visible = false;
      joint('elbowL').add(spear);
    } else if (id === 'kungfu') {
      const wrap = mesh(new THREE.CylinderGeometry(0.105, 0.1, 0.13, 12), toon(0xe23d4a), 0, -0.2, 0);
      joint(`elbow${side}`).add(wrap);
    }
  }
  if (id === 'nebula') {
    // Stars on the chest.
    for (const [x, y] of [[-0.14, 0.42], [0.1, 0.52], [0.16, 0.3], [-0.05, 0.27]]) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      star.position.set(x, y, 0.285);
      joint('upper').add(star);
    }
    body.add(makeMouth(live));
  } else if (id === 'zombie') {
    // Rips in the shirt with skin showing through.
    for (const [x, y, turn] of [[-0.13, 0.5, 0.5], [0.12, 0.36, -0.4], [0.02, 0.26, 0.2]]) {
      const rip = mesh(new THREE.SphereGeometry(0.07, 10, 8), toon(LOOKS.zombie.skin), x, y, 0.27);
      rip.scale.set(1.5, 0.4, 0.5);
      rip.rotation.z = turn;
      joint('upper').add(rip);
    }
  } else if (id === 'ghost') {
    // No legs: the sheet trails off into a wisp.
    for (const [y, z, size] of [[-0.02, 0, 0.33], [-0.2, -0.03, 0.29], [-0.36, -0.1, 0.23], [-0.49, -0.2, 0.17], [-0.58, -0.32, 0.11], [-0.61, -0.43, 0.06]]) {
      joint('upper').add(lined(mesh(new THREE.SphereGeometry(size, 18, 12), toon(LOOKS.ghost.shirt), 0, y, z)));
    }
  } else if (id === 'blackhole') {
    // A small hole in the chest, with its own ring.
    const hole = whirl(0.16, live);
    hole.position.set(0, 0.44, 0.31);
    hole.rotation.x = Math.PI / 2;
    joint('upper').add(hole);
    body.add(makeMouth(live));
  } else if (id === 'spartan') {
    const cape = lined(mesh(new THREE.BoxGeometry(0.62, 1, 0.04).translate(0, -0.5, 0), toon(0xb01c1c), 0, 0.62, -0.3));
    cape.rotation.x = 0.14;
    joint('upper').add(cape);
  } else if (id === 'mirror') {
    // A gold-framed looking glass on the chest, with two streaks of light across it.
    const frame = lined(mesh(new THREE.TorusGeometry(0.17, 0.03, 10, 30), toon(0xe9c46a), 0, 0.42, 0.3));
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.165, 30), new THREE.MeshBasicMaterial({ color: 0x9fe6ff }));
    glass.position.set(0, 0.42, 0.305);
    for (const part of [frame, glass]) part.scale.y = 1.2;
    for (const [x, thick] of [[-0.04, 0.05], [0.05, 0.022]]) {
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(thick, 0.24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      streak.position.set(x, 0.42, 0.312);
      streak.rotation.z = -0.5;
      joint('upper').add(streak);
    }
    joint('upper').add(frame, glass);
  } else if (id === 'copycat') {
    // A patch from each of five fighters sewn to the vest, and a striped tail.
    for (const [i, from] of (['fire', 'water', 'earth', 'kungfu', 'dragon'] as const).entries()) {
      const patch = mesh(new THREE.BoxGeometry(0.11, 0.11, 0.03), toon(COLORS[from]), [-0.14, 0.13, -0.02, -0.15, 0.15][i], [0.52, 0.5, 0.38, 0.24, 0.26][i], 0.285);
      patch.rotation.z = i * 0.9;
      joint('upper').add(patch);
    }
    const bend = new THREE.CatmullRomCurve3([[0, 0.05, -0.25], [-0.25, -0.25, -0.6], [-0.7, -0.3, -0.6], [-0.95, 0.1, -0.5], [-0.8, 0.45, -0.45]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    joint('upper').add(lined(mesh(new THREE.TubeGeometry(bend, 28, 0.075, 10), toon(LOOKS.copycat.skin))));
    for (const at of [0.3, 0.5, 0.7, 0.9]) {
      const ring = mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 14), toon(LOOKS.copycat.hair));
      ring.position.copy(bend.getPoint(at));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), bend.getTangent(at));
      joint('upper').add(ring);
    }
    body.add(makeMouth(live));
  } else if (id === 'mouse') {
    // A long bare tail.
    const bend = new THREE.CatmullRomCurve3([[0, 0.02, -0.25], [-0.2, -0.35, -0.6], [-0.65, -0.55, -0.7], [-1.05, -0.2, -0.6], [-1.25, 0.3, -0.5]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    joint('upper').add(lined(mesh(new THREE.TubeGeometry(bend, 28, 0.04, 8), toon(LOOKS.mouse.shoes))));
  } else if (id === 'kungfu') {
    // The two edges of the jacket crossing, and the ends of the black belt.
    for (const side of [-1, 1]) {
      const edge = mesh(new THREE.BoxGeometry(0.045, 0.46, 0.03), toon(0x1b1b22), side * 0.085, 0.45, 0.285);
      edge.rotation.z = side * -0.38;
      const end = mesh(new THREE.BoxGeometry(0.06, 0.24, 0.025), toon(0x1b1b22), side * 0.06, 0.02, 0.29 * wide);
      end.rotation.z = side * 0.25;
      joint('upper').add(edge, end);
    }
  }
}

export interface Actor {
  readonly id: FighterId;
  readonly group: THREE.Group;
  readonly live: readonly Live[];
  /** The pose on show, on its way to the one the fight asks for. */
  pose: Pose3d;
}

export function makeActor(id: FighterId): Actor {
  const live: Live[] = [];
  const costume = id === 'dragon' ? partsFor('dragon', LOOKS.dragon)[1] : [];
  const group = makeFigure({ ...LOOKS[id], size: SIZE[id] }, hairFor(id, live), costume);
  dress(id, group, live);
  return { id, group, live, pose: {} };
}

// ---------------------------------------------------------------- poses

const GUARD: Pose3d = {
  armL: { fwd: 1.05, out: 0.05, bend: 1.75 },
  armR: { fwd: 0.8, out: 0.1, bend: 1.95 },
  legL: { fwd: 0.38, out: 0.1, bend: 0.35 },
  legR: { fwd: -0.3, out: 0.14, bend: 0.35 },
  lift: -0.05,
  yaw: -0.35,
  pitch: 0.08,
};
/** Nobody mistakes a zombie: both arms straight out in front. */
const SHAMBLE: Pose3d = { ...GUARD, armL: { fwd: 1.5, out: 0, bend: 0.12 }, armR: { fwd: 1.3, out: 0, bend: 0.2 }, yaw: 0, headTilt: 0.18 };
/** The spear stands beside the face, not in front of it. */
const ARMED: Pose3d = { ...GUARD, armL: { fwd: 0.75, out: 0.45, bend: 2 } };
const LYING: Pose3d = {
  armL: { out: 1.2, bend: 0.3 },
  armR: { out: 1.5, bend: 0.2 },
  legL: { out: 0.25, bend: 0.2 },
  legR: { out: 0.2, fwd: 0.3, bend: 0.5 },
  lift: -0.78,
  spinX: -Math.PI / 2,
};

/** The pose for a moment of the fight. `time` runs all the time, for breathing and bouncing. */
export function fightPose(f: Fighter, time: number, walking: boolean): Pose3d {
  const bounce = Math.sin(time * 7);
  const { speed, spear } = FIGHTERS[f.id];
  const arm = f.side === 1 && !spear ? 'armR' : 'armL';
  const leg = f.side === 1 ? 'legR' : 'legL';
  switch (f.state) {
    case 'punch': {
      const at = f.t * speed;
      const turned = spear ? -1 : f.side;
      if (at < MOVES.punch.from * 0.5) return { ...GUARD, [arm]: { fwd: 0.3, out: 0.2, bend: 2.2 }, yaw: turned * 0.3 };
      if (at > MOVES.punch.to + 0.03) return GUARD;
      return { ...GUARD, [arm]: { fwd: spear ? 1.9 : 2.15, out: -0.12, bend: 0 }, yaw: turned * -0.6, pitch: 0.2 };
    }
    case 'kick': {
      const at = f.t * speed;
      const base: Pose3d = { ...GUARD, legL: { fwd: -0.1, bend: 0.2 }, legR: { fwd: -0.1, bend: 0.2 } };
      if (at < MOVES.kick.from * 0.7) return { ...base, [leg]: { fwd: 1.3, bend: 1.9 }, pitch: -0.1 };
      if (at > MOVES.kick.to + 0.06) return GUARD;
      return { ...base, [leg]: { fwd: 1.75, bend: 0 }, pitch: -0.45, yaw: f.side * -0.5, lift: 0.02 };
    }
    case 'tail':
      // The whole figure spins (see fightWorld.ts); the arms fly out with it.
      return { ...GUARD, armL: { out: 1.3, bend: 0.3 }, armR: { out: 1.3, bend: 0.3 }, yaw: 0, pitch: 0.3, lift: -0.1 };
    case 'grab':
      return {
        ...GUARD,
        armL: { fwd: 1.45, out: f.landed ? 0.05 : 0.35, bend: 0.15 },
        armR: { fwd: 1.45, out: f.landed ? 0.05 : 0.35, bend: 0.15 },
        yaw: 0,
        pitch: 0.35,
      };
    case 'carry': {
      const s = walking ? Math.sin(f.walked * 4) * 0.5 : 0;
      // The arms begin to shake as the time runs out.
      const tired = Math.max(0, f.t / CARRY_TIME - 0.5) * Math.sin(time * 40) * 0.12;
      return {
        armL: { fwd: 3.05, out: 0.12 + tired, bend: 0.1 },
        armR: { fwd: 3.05, out: 0.12 - tired, bend: 0.1 },
        legL: { fwd: -s, out: 0.15, bend: 0.25 },
        legR: { fwd: s, out: 0.15, bend: 0.25 },
        lift: -0.04,
        headNod: -0.15,
      };
    }
    case 'held': {
      const kick = Math.sin(time * 16) * 0.5;
      return { armL: { out: 1.3 + kick }, armR: { out: 1.3 - kick }, legL: { fwd: kick, bend: 0.5 }, legR: { fwd: -kick, bend: 0.5 }, spinX: -Math.PI / 2 };
    }
    case 'thrown':
      return { ...LYING, lift: 0, armL: { out: 2.3 }, armR: { out: 2.3 } };
    case 'down':
      return LYING;
    case 'parry':
      return { ...GUARD, armL: { fwd: 1.5, out: -0.55, bend: 1.5 }, armR: { fwd: 1.4, out: -0.55, bend: 1.5 }, yaw: 0, pitch: -0.05, lift: -0.1 };
    case 'trapped': {
      // Both feet are caught: all they can do is wave and sway.
      const sway = Math.sin(time * 9);
      return { armL: { fwd: 0.5, out: 1.5 + sway * 0.5, bend: 0.4 }, armR: { fwd: 0.5, out: 1.5 - sway * 0.5, bend: 0.4 }, legL: { out: 0.05 }, legR: { out: 0.05 }, roll: sway * 0.16, pitch: 0.12, headNod: -0.2 };
    }
    case 'hurt':
      return {
        // A spear stays off the floor.
        armL: { fwd: 0.2, out: 0.7, bend: spear ? 2.3 : 0.5 },
        armR: { fwd: 0.1, out: 0.9, bend: 0.4 },
        legL: { fwd: 0.35, bend: 0.3 },
        legR: { fwd: -0.35, bend: 0.5 },
        pitch: -0.4,
        headNod: -0.35,
        headTilt: f.side * 0.25,
        yaw: f.side * 0.3,
      };
    case 'special':
      return specialPose(f, time);
    case 'pull':
      // Leans back with both arms out, holding the hole open.
      return { ...GUARD, armL: { fwd: 1.6, out: 0.35, bend: 0.1 }, armR: { fwd: 1.6, out: 0.35, bend: 0.1 }, legL: { fwd: 0.5, bend: 0.5 }, legR: { fwd: -0.3, bend: 0.4 }, yaw: 0, pitch: -0.2, lift: -0.08 + Math.sin(time * 40) * 0.015 };
    case 'win':
      return { armL: { out: 2.75 + bounce * 0.12 }, armR: { out: 2.75 - bounce * 0.12 }, legL: { out: 0.15 }, legR: { out: 0.15 }, lift: Math.abs(bounce) * 0.14, headNod: -0.15 };
    case 'stand': {
      if (f.y > 0) return { ...GUARD, legL: { fwd: 1.2, bend: 1.7 }, legR: { fwd: 0.5, bend: 1.9 }, armL: { out: 1.1, bend: 0.8 }, armR: { out: 1.1, bend: 0.8 } };
      const guard = f.id === 'zombie' ? SHAMBLE : spear ? ARMED : GUARD;
      if (f.id === 'ghost') return { ...GUARD, yaw: 0, lift: 0.12 + Math.sin(time * 3) * 0.07, pitch: walking ? 0.25 : 0.05 };
      if (!walking) return { ...guard, lift: -0.05 + bounce * 0.018 };
      const s = Math.sin(f.walked * 3.4) * 0.55;
      const step = Math.cos(f.walked * 3.4);
      return {
        ...guard,
        legL: { fwd: s, out: 0.1, bend: 0.3 + Math.max(0, step) * 0.7 },
        legR: { fwd: -s, out: 0.1, bend: 0.3 + Math.max(0, -step) * 0.7 },
        lift: -0.03 + Math.abs(s) * 0.05,
      };
    }
  }
}

function specialPose(f: Fighter, time: number): Pose3d {
  const { cast } = SPECIALS[f.uses];
  const ready = f.t < cast;
  switch (f.uses) {
    case 'fire':
    case 'water':
      // Gathers it at the hip, then pushes it out with both hands.
      return ready
        ? { ...GUARD, armL: { fwd: 0.1, out: -0.3, bend: 1.3 }, armR: { fwd: -0.2, out: 0.1, bend: 1.3 }, yaw: 0.9, lift: -0.12 }
        : { ...GUARD, armL: { fwd: 1.8, out: -0.12 }, armR: { fwd: 1.8, out: -0.12 }, yaw: 0, pitch: 0.25 };
    case 'giant':
      return ready
        ? { ...GUARD, legR: { fwd: 1.7, bend: 1.2 }, armL: { out: 2.4 }, armR: { out: 2.4 }, yaw: 0, pitch: -0.2, lift: 0.05 }
        : { ...GUARD, legL: { fwd: 0.6, out: 0.3, bend: 0.8 }, legR: { fwd: 0.6, out: 0.3, bend: 0.8 }, armL: { out: 0.8 }, armR: { out: 0.8 }, yaw: 0, pitch: 0.3, lift: -0.18 };
    case 'earth':
      return ready
        ? { ...GUARD, armL: { fwd: 2.9, out: 0.1, bend: 0.3 }, armR: { fwd: 2.9, out: 0.1, bend: 0.3 }, yaw: 0, pitch: -0.2 }
        : { ...GUARD, armL: { fwd: 0.75, out: 0.1 }, armR: { fwd: 0.75, out: 0.1 }, legL: { fwd: 1.3, out: 0.2, bend: 2 }, legR: { fwd: 0.2, bend: 1.6 }, yaw: 0, pitch: 0.95, lift: -0.3 };
    case 'nebula':
      return { armL: { out: 1.9, bend: 0.4 }, armR: { out: 1.9, bend: 0.4 }, legL: { out: 0.12, bend: 0.5 }, legR: { out: 0.05, bend: 0.3 }, lift: 0.25, headNod: -0.2, yaw: Math.sin(time * 6) * 0.1 };
    case 'zombie':
      return ready
        ? { ...SHAMBLE, armL: { fwd: 2.7, out: 0.3, bend: 0.4 }, armR: { fwd: 2.7, out: 0.3, bend: 0.4 }, pitch: -0.25, headNod: -0.3 }
        : { ...SHAMBLE, armL: { fwd: 1.6, out: 0.35 }, armR: { fwd: 1.6, out: 0.35 }, pitch: 0.2 };
    case 'dragon':
      // A deep breath in, then the head goes forward and the arms back.
      return ready
        ? { ...GUARD, armL: { out: 1.3, bend: 0.8 }, armR: { out: 1.3, bend: 0.8 }, yaw: 0, pitch: -0.35, headNod: -0.3 }
        : { ...GUARD, armL: { fwd: -0.7, out: 0.5, bend: 0.5 }, armR: { fwd: -0.7, out: 0.5, bend: 0.5 }, yaw: 0, pitch: 0.4, headNod: -0.35 };
    case 'ghost':
      // Looms up behind them, then BOO.
      return f.t < cast + SCARE_DELAY
        ? { armL: { out: 2.3, bend: 0.5 }, armR: { out: 2.3, bend: 0.5 }, lift: 0.35, pitch: -0.25, headNod: -0.1 }
        : { armL: { fwd: 1.7, out: 0.5 }, armR: { fwd: 1.7, out: 0.5 }, lift: 0.3, pitch: 0.55, headNod: -0.4 };
    case 'blackhole':
      // Holds it overhead, then slams it down.
      return f.t < cast + NOVA_DELAY
        ? { ...GUARD, armL: { fwd: 2.9, out: 0.35 }, armR: { fwd: 2.9, out: 0.35 }, yaw: 0, pitch: -0.12, lift: 0.1 + Math.sin(time * 30) * 0.02 }
        : { ...GUARD, armL: { out: 1.5 }, armR: { out: 1.5 }, legL: { fwd: 0.5, out: 0.3, bend: 0.8 }, legR: { fwd: 0.5, out: 0.3, bend: 0.8 }, yaw: 0, pitch: 0.25, lift: -0.15 };
    case 'spartan':
      // Draws the spear back, then one long thrust from a deep step.
      return ready
        ? { ...GUARD, armR: { fwd: 1.3, out: 0.1, bend: 0.9 }, armL: { fwd: -0.7, out: 0.25, bend: 2.2 }, yaw: -0.7, pitch: -0.1, lift: -0.12 }
        : { ...GUARD, armR: { fwd: -0.4, out: 0.5, bend: 0.6 }, armL: { fwd: 2, out: -0.1, bend: 0 }, legR: { fwd: 1.1, out: 0.1, bend: 1 }, legL: { fwd: -0.8, out: 0.1, bend: 0.1 }, yaw: 0.6, pitch: 0.3, lift: -0.25 };
    case 'mouse':
      // Lifts it overhead, and throws it at their feet.
      return ready
        ? { ...GUARD, armL: { fwd: 2.7, out: 0.1, bend: 0.3 }, armR: { fwd: 2.7, out: 0.1, bend: 0.3 }, yaw: 0, pitch: -0.25 }
        : { ...GUARD, armL: { fwd: 1.2, out: -0.1 }, armR: { fwd: 1.2, out: -0.1 }, yaw: 0, pitch: 0.45 };
    case 'mirror':
      // Both palms out, still as glass.
      return { ...GUARD, armL: { fwd: 1.6, out: 0.15, bend: 0.5 }, armR: { fwd: 1.6, out: 0.15, bend: 0.5 }, legL: { out: 0.2, bend: 0.2 }, legR: { out: 0.2, bend: 0.2 }, yaw: 0, pitch: 0 };
    case 'kungfu': {
      if (f.landed >= 6) return { ...GUARD, legL: { fwd: -0.1, bend: 0.2 }, legR: { fwd: 1.9 }, pitch: -0.5, yaw: -0.5 };
      const arm = f.side === 1 ? 'armR' : 'armL';
      return { ...GUARD, [arm]: { fwd: 2.2, out: -0.1, bend: 0 }, legL: { fwd: 0.8, bend: 0.9 }, legR: { fwd: -0.7, bend: 0.3 }, pitch: 0.35, yaw: f.side * -0.6 };
    }
  }
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Eases the figure towards `to`, so moves flow into each other, and keeps its flames and stars alive. */
export function moveActor(actor: Actor, to: Pose3d, dt: number, time: number): void {
  const k = 1 - Math.exp(-dt * 26);
  const from = actor.pose;
  const next: Pose3d = {};
  for (const arm of ['armL', 'armR', 'legL', 'legR'] as const) {
    const rest = arm.startsWith('arm') ? 0.12 : 0.04;
    next[arm] = {
      fwd: mix(from[arm]?.fwd ?? 0, to[arm]?.fwd ?? 0, k),
      out: mix(from[arm]?.out ?? rest, to[arm]?.out ?? rest, k),
      bend: mix(from[arm]?.bend ?? 0, to[arm]?.bend ?? 0, k),
    };
  }
  for (const key of ['lift', 'pitch', 'roll', 'spinX', 'yaw', 'headTilt', 'headNod'] as const) {
    next[key] = mix(from[key] ?? 0, to[key] ?? 0, k);
  }
  actor.pose = next;
  setJoints(actor.group, next);
  for (const { part, flicker, orbit, flap } of actor.live) {
    if (flicker !== undefined) part.scale.y = 1 + Math.sin(time * 13 + flicker * 2.1) * 0.22;
    if (orbit !== undefined) part.rotation.y = time * orbit;
    if (flap !== undefined) part.rotation.y = flap * (0.2 + Math.sin(time * 5) * 0.3);
  }
}
