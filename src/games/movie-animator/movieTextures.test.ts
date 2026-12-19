import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { dropSizedTextures, dropTextures, faceTexture, iconTexture, panelTexture } from './movieTextures';

/** A context that accepts every call; gradients and the like hand back the same stand-in. */
function anyContext(): CanvasRenderingContext2D {
  const proxy: object = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
        return () => proxy;
      },
    },
  );
  return proxy as CanvasRenderingContext2D;
}

/** Just enough of a Phaser scene to hold textures by key. */
function fakeScene(): { scene: Phaser.Scene; keys: () => string[] } {
  const textures = new Map<string, unknown>();
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      addCanvas: (key: string, canvas: unknown) => {
        textures.set(key, canvas);
        return {};
      },
      remove: (key: string) => {
        textures.delete(key);
      },
      getTextureKeys: () => [...textures.keys()],
    },
  } as unknown as Phaser.Scene;
  return { scene, keys: () => [...textures.keys()] };
}

describe('movieTextures', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubCanvas(): void {
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => anyContext() }),
    });
  }

  const look = { fill: '#111', edge: '#222' };

  it('drops the textures that belong to one window size and keeps the pictures that do not', () => {
    stubCanvas();
    const { scene, keys } = fakeScene();
    iconTexture(scene, 'tab-cast', () => undefined);
    panelTexture(scene, 'dock', 700, 120, () => undefined);
    panelTexture(scene, 'bg-park', 680, 300, () => undefined);
    faceTexture(scene, 90, 60, look);
    expect(keys()).toHaveLength(4);

    dropSizedTextures(scene);
    expect(keys()).toEqual(['movie-icon-tab-cast']);
  });

  it('does not pile up one set of textures per size while a window is being resized', () => {
    stubCanvas();
    const { scene, keys } = fakeScene();
    for (let width = 600; width < 700; width += 2) {
      dropSizedTextures(scene);
      panelTexture(scene, 'dock', width, 120, () => undefined);
      panelTexture(scene, 'bg-park', width - 20, 300, () => undefined);
      faceTexture(scene, width / 8, 60, look);
    }
    expect(keys()).toHaveLength(3);
  });

  it('leaves other games textures alone when everything of ours is dropped', () => {
    stubCanvas();
    const { scene, keys } = fakeScene();
    scene.textures.addCanvas('blob-panel-1', {} as HTMLCanvasElement);
    iconTexture(scene, 'tab-cast', () => undefined);
    dropSizedTextures(scene);
    expect(keys()).toContain('blob-panel-1');
    dropTextures(scene);
    expect(keys()).toEqual(['blob-panel-1']);
  });
});
