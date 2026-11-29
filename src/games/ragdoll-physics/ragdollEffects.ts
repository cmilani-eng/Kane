/**
 * Ragdoll Physics — the flourishes that make things feel good: dust, stars, confetti, smoke,
 * shock rings, comic words, floating star counts, a rising ghost and the shake of a heavy landing. Everything is
 * placed in the room's own units. With reduced motion on, nothing shakes.
 *
 * Called by: ragdollShow.ts, RagdollPhysicsScene.ts
 */
import type Phaser from 'phaser';
import { isReduceMotion } from '../../database/motionPrefs';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { ghostSprite } from './ragdollArt';
import { circlePoints, clamp, type Vec } from './ragdollMatter';
import { ART_SCALE, textureFor } from './ragdollTextures';

type Kind = 'dust' | 'star' | 'confetti' | 'smoke' | 'ring';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: number;
  turn: number;
  spin: number;
}

interface Ghost {
  image: Phaser.GameObjects.Image;
  from: Vec;
  age: number;
}

interface Label {
  text: Phaser.GameObjects.Text;
  age: number;
  life: number;
  rise: number;
}

const MOST_PARTICLES = 260;
const MOST_LABELS = 14;
const GHOST = { life: 2600, rise: 170 };
const PARTY = [0xff5d73, 0xffd23f, 0x4fd1ff, 0x7ee081, 0xc59bff, 0xff8fd0];

const between = (min: number, max: number): number => min + Math.random() * (max - min);

export class RagdollEffects {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Container;
  private readonly ink: Phaser.GameObjects.Graphics;
  private particles: Particle[] = [];
  private labels: Label[] = [];
  private ghosts: Ghost[] = [];
  private shaking = 0;
  /** The room's size, so that words and counts stay inside it. */
  private room = { w: Infinity, h: Infinity };

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
    this.scene = scene;
    this.layer = layer;
    this.ink = scene.add.graphics();
    layer.add(this.ink);
  }

  fitTo(w: number, h: number): void {
    this.room = { w, h };
  }

  private add(kind: Kind, at: Vec, extra: Partial<Particle>): void {
    if (this.particles.length >= MOST_PARTICLES) this.particles.shift();
    this.particles.push({
      kind,
      x: at.x,
      y: at.y,
      vx: 0,
      vy: 0,
      age: 0,
      life: 500,
      size: 4,
      color: 0xffffff,
      turn: between(0, Math.PI * 2),
      spin: between(-0.012, 0.012),
      ...extra,
    });
  }

  dust(at: Vec, count: number, strength = 1): void {
    for (let i = 0; i < count; i++) {
      this.add('dust', at, {
        vx: between(-0.11, 0.11) * strength,
        vy: between(-0.09, 0.02) * strength,
        life: between(300, 620),
        size: between(3, 7) * Math.min(1.8, strength),
        color: 0xdbe9ff,
      });
    }
  }

  stars(at: Vec, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + between(-0.3, 0.3);
      this.add('star', at, {
        vx: Math.cos(angle) * between(0.1, 0.24),
        vy: Math.sin(angle) * between(0.1, 0.24),
        life: between(350, 600),
        size: between(4.5, 8),
        color: 0xffe06a,
      });
    }
  }

  confetti(at: Vec, count: number, color?: number): void {
    for (let i = 0; i < count; i++) {
      this.add('confetti', at, {
        vx: between(-0.24, 0.24),
        vy: between(-0.34, 0.05),
        life: between(700, 1300),
        size: between(3, 5.5),
        color: color ?? PARTY[Math.floor(Math.random() * PARTY.length)],
      });
    }
  }

  smoke(at: Vec, count: number, drift: Vec = { x: 0, y: 0 }): void {
    for (let i = 0; i < count; i++) {
      this.add('smoke', at, {
        vx: drift.x + between(-0.04, 0.04),
        vy: drift.y + between(-0.06, 0.02),
        life: between(420, 760),
        size: between(4, 9),
        color: 0xc9d4ea,
      });
    }
  }

  ring(at: Vec, radius: number, color = 0xffffff): void {
    this.add('ring', at, { life: 340, size: radius, color });
  }

  private label(at: Vec, value: string, size: number, color: string, life: number, rise: number, tilt: number): void {
    if (this.labels.length >= MOST_LABELS) this.labels.shift()?.text.destroy();
    const text = this.scene.add
      .text(at.x, at.y, value, {
        fontFamily: HUB_FONT,
        fontSize: `${size}px`,
        fontStyle: '900',
        color,
        stroke: '#1b1030',
        strokeThickness: Math.max(4, size * 0.2),
      })
      .setOrigin(0.5)
      .setResolution(2)
      .setRotation(tilt);
    const half = Math.min(text.width / 2 + 6, this.room.w / 2);
    text.setPosition(clamp(at.x, half, this.room.w - half), clamp(at.y, size + 6, this.room.h - size / 2));
    this.layer.add(text);
    this.labels.push({ text, age: 0, life, rise });
  }

  /** A comic-book word that jumps out and fades. */
  word(at: Vec, value: string, color = '#ffe06a', size = 28): void {
    this.label(at, value, size, color, 720, 0.035, between(-0.22, 0.22));
  }

  /** A star count that floats up from where it was earned. */
  earned(at: Vec, amount: number): void {
    // Above any comic word shouted from the same spot.
    this.label({ x: at.x, y: at.y - 56 }, `★ +${amount}`, amount >= 30 ? 30 : 21, '#ffe06a', 1000, 0.055, 0);
  }

  /** A little ghost rises from a dummy that has died, and fades away. */
  ghost(at: Vec): void {
    const image = this.scene.add.image(at.x, at.y, textureFor(this.scene, 'ghost', ghostSprite)).setScale(1 / ART_SCALE);
    this.layer.add(image);
    this.ghosts.push({ image, from: { ...at }, age: 0 });
  }

  private floatGhosts(ms: number): void {
    const sway = isReduceMotion() ? 0 : 9;
    this.ghosts = this.ghosts.filter((ghost) => {
      ghost.age += ms;
      const t = ghost.age / GHOST.life;
      if (t >= 1) {
        ghost.image.destroy();
        return false;
      }
      ghost.image.setPosition(ghost.from.x + Math.sin(t * 11) * sway, ghost.from.y - GHOST.rise * t);
      ghost.image.setAlpha(Math.min(1, t * 7, (1 - t) * 2));
      return true;
    });
  }

  shake(strength: number): void {
    if (!isReduceMotion()) this.shaking = Math.min(14, Math.max(this.shaking, strength));
  }

  /** Moves everything on by `ms`; returns how far to nudge the room, in screen pixels. */
  update(ms: number): Vec {
    this.ink.clear();
    const alive: Particle[] = [];
    for (const p of this.particles) {
      p.age += ms;
      if (p.age >= p.life) continue;
      alive.push(p);
      const left = 1 - p.age / p.life;
      if (p.kind === 'confetti') p.vy += 0.0007 * ms;
      else if (p.kind === 'smoke') p.vy -= 0.00006 * ms;
      else if (p.kind === 'dust') p.vx *= 1 - 0.003 * ms;
      p.x += p.vx * ms;
      p.y += p.vy * ms;
      p.turn += p.spin * ms;
      this.paint(p, left);
    }
    this.particles = alive;

    this.labels = this.labels.filter((label) => {
      label.age += ms;
      if (label.age >= label.life) {
        label.text.destroy();
        return false;
      }
      const t = label.age / label.life;
      label.text.y -= label.rise * ms;
      // Pops in a little too big, then settles.
      label.text.setScale(t < 0.18 ? 0.5 + (t / 0.18) * 0.72 : Math.max(1, 1.22 - (t - 0.18) * 1.4));
      label.text.setAlpha(t > 0.7 ? (1 - t) / 0.3 : 1);
      return true;
    });

    this.floatGhosts(ms);

    this.shaking = Math.max(0, this.shaking - ms * 0.045);
    if (this.shaking <= 0) return { x: 0, y: 0 };
    return { x: between(-1, 1) * this.shaking, y: between(-1, 1) * this.shaking };
  }

  private paint(p: Particle, left: number): void {
    if (p.kind === 'ring') {
      this.ink.lineStyle(7 * left + 1, p.color, left);
      this.ink.strokePoints(circlePoints(p.x, p.y, p.size * (1 - left * left), 32) as Phaser.Math.Vector2[], true, true);
    } else if (p.kind === 'dust' || p.kind === 'smoke') {
      this.ink.fillStyle(p.color, left * (p.kind === 'smoke' ? 0.5 : 0.62));
      this.ink.fillPoints(circlePoints(p.x, p.y, p.size * (1.5 - left * 0.5), 9) as Phaser.Math.Vector2[], true);
    } else if (p.kind === 'star') {
      this.ink.fillStyle(p.color, left);
      const arm = p.size * (0.5 + left * 0.5);
      for (const offset of [0, Math.PI / 2]) {
        const a = p.turn + offset;
        const along = { x: Math.cos(a) * arm, y: Math.sin(a) * arm };
        const across = { x: -Math.sin(a) * arm * 0.28, y: Math.cos(a) * arm * 0.28 };
        this.ink.fillTriangle(p.x + along.x, p.y + along.y, p.x + across.x, p.y + across.y, p.x - across.x, p.y - across.y);
        this.ink.fillTriangle(p.x - along.x, p.y - along.y, p.x + across.x, p.y + across.y, p.x - across.x, p.y - across.y);
      }
    } else {
      this.ink.fillStyle(p.color, Math.min(1, left * 2));
      const wide = { x: Math.cos(p.turn) * p.size, y: Math.sin(p.turn) * p.size };
      const thin = { x: -Math.sin(p.turn) * p.size * 0.45, y: Math.cos(p.turn) * p.size * 0.45 };
      this.ink.fillTriangle(p.x - wide.x, p.y - wide.y, p.x + thin.x, p.y + thin.y, p.x + wide.x, p.y + wide.y);
      this.ink.fillTriangle(p.x - wide.x, p.y - wide.y, p.x - thin.x, p.y - thin.y, p.x + wide.x, p.y + wide.y);
    }
  }

  clear(): void {
    this.particles = [];
    for (const label of this.labels) label.text.destroy();
    this.labels = [];
    for (const ghost of this.ghosts) ghost.image.destroy();
    this.ghosts = [];
    this.shaking = 0;
    this.ink.clear();
  }
}
