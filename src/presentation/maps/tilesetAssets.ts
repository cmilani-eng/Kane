/**
 * Procedural tileset + unit/building placeholder textures (Phaser 4).
 * Richer faction-colored placeholders until production sheets land.
 * All keys are prefixed to avoid collisions in single-engine build.
 */
import Phaser from 'phaser';

export const TILE = {
  grass: 1,
  dirt: 2,
  path: 3,
  moss: 4,
  crystal: 5,
} as const;

/** Horizontal tileset sheet → key `${prefix}tileset`. */
export function generateTilesetTexture(scene: Phaser.Scene, prefix = ''): void {
  const size = 40;
  const n = 6;
  const canvas = document.createElement('canvas');
  canvas.width = size * n;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const speckled = (
    index: number,
    base: string,
    mid: string,
    hi: string,
    density: number,
  ) => {
    const x0 = index * size;
    ctx.fillStyle = base;
    ctx.fillRect(x0, 0, size, size);
    for (let i = 0; i < density; i++) {
      const px = x0 + 3 + ((i * 17) % 34);
      const py = 3 + ((i * 13) % 34);
      ctx.fillStyle = i % 3 === 0 ? hi : mid;
      ctx.fillRect(px, py, 2 + (i % 2), 2);
    }
    // Soft edge vignette
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x0, 0, size, 3);
    ctx.fillRect(x0, size - 3, size, 3);
  };

  speckled(0, '#1a2a20', '#1a2a20', '#1a2a20', 0);
  speckled(1, '#2a4a38', '#355447', '#4a6a55', 18);
  speckled(2, '#5a4a32', '#6b573c', '#7a6848', 14);
  speckled(3, '#4a4030', '#5c4e38', '#6a5a42', 10);
  speckled(4, '#3a5544', '#4a6a55', '#5a7a66', 16);
  // Crystal flecks for Weirdos-flavored ground
  speckled(5, '#2a3a48', '#3a4a5a', '#6ecfbf', 12);
  ctx.fillStyle = '#e87aa8';
  ctx.beginPath();
  ctx.arc(5 * size + 28, 12, 3, 0, Math.PI * 2);
  ctx.fill();

  const key = `${prefix}tileset`;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}
