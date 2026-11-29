/**
 * Blob Evolution — what Speed Chase puts over the 3D view: the cutscene's black bars,
 * captions, title and skip key, then the warning banner and the arrows to what is off screen.
 *
 * Called by: src/games/blob-evolution/BlobEvolutionScene.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { type BlobChaseBanner, blobChaseBanner, blobChaseCaption } from '../../../games/blob-evolution/blobCopy';
import type { ChaseView, EdgeArrow } from './blobSpeedChase';

/** Above the HUD and the touch stick, below the panels. */
const DEPTH = 24;
const BAR_SHARE = 0.1;

const BANNER_COLORS: Record<BlobChaseBanner, string> = {
  start: '#dbe9f7',
  roar: '#ffd23f',
  hunt: '#ff6b6b',
  hidden: '#7be0ff',
  rest: '#8df4bc',
};

function bannerFor(view: ChaseView): BlobChaseBanner | null {
  if (view.stage !== 'chase') return null;
  if (view.hidden) return 'hidden';
  if (view.phase === 'roar') return 'roar';
  if (view.phase === 'rest') return view.headStart ? 'start' : 'rest';
  return 'hunt';
}

export class ChaseHud {
  private readonly scene: Phaser.Scene;
  private readonly bars: [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Rectangle];
  private readonly caption: Phaser.GameObjects.Text;
  private readonly title: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private readonly skip: Phaser.GameObjects.Container;
  private readonly devilArrow: Phaser.GameObjects.Container;
  private readonly spotArrow: Phaser.GameObjects.Container;
  private readonly onSkip: () => void;
  /** 0 to 1: how far the black bars are in. */
  private letterbox = 1;
  private laidOutFor = '';
  private shownBanner: BlobChaseBanner | null = null;

  constructor(scene: Phaser.Scene, onSkip: () => void) {
    this.scene = scene;
    this.onSkip = onSkip;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const words = (size: number, color: string): Phaser.GameObjects.Text =>
      scene.add
        .text(0, 0, '', {
          fontFamily: HUB_FONT,
          fontSize: `${size}px`,
          fontStyle: '800',
          color,
          align: 'center',
          stroke: '#12030a',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setResolution(dpr)
        .setDepth(DEPTH + 1);

    this.bars = [
      scene.add.rectangle(0, 0, 10, 10, 0x000000, 1).setOrigin(0, 0).setDepth(DEPTH),
      scene.add.rectangle(0, 0, 10, 10, 0x000000, 1).setOrigin(0, 1).setDepth(DEPTH),
    ];
    this.caption = words(19, '#ffffff');
    this.title = words(56, '#ff3b30').setText('SPEED CHASE').setStroke('#2a0004', 10).setShadow(0, 6, '#000000', 10, true, true);
    this.banner = words(19, '#ffffff').setVisible(false);

    const label = words(14, '#061827').setStroke('#061827', 0).setText(t('blob.chase.skip'));
    const width = Math.ceil(label.width) + 32;
    const face = scene.add.graphics();
    face.fillStyle(0x328da8, 1).fillRoundedRect(-width / 2, -15, width, 36, 13);
    face.fillStyle(0x7be0ff, 1).fillRoundedRect(-width / 2, -19, width, 36, 13);
    label.setPosition(0, -1);
    const hit = scene.add.rectangle(0, 0, width, 44, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', onSkip);
    this.skip = scene.add.container(0, 0, [face, label, hit]).setDepth(DEPTH + 2);
    this.skip.setSize(width, 44);

    this.devilArrow = this.makeArrow(0xff3b30, '👿');
    this.spotArrow = this.makeArrow(0x58ff9a, '');

    const keyboard = scene.input.keyboard;
    keyboard?.on('keydown-ENTER', this.onKey, this);
    keyboard?.on('keydown-SPACE', this.onKey, this);
    keyboard?.on('keydown-ESC', this.onKey, this);
  }

  /** A held-down key (the Enter that started the game) does not skip. */
  private onKey(event: KeyboardEvent): void {
    if (!event.repeat) this.onSkip();
  }

  /** A triangle that turns to point the way, with an optional picture that stays upright. */
  private makeArrow(color: number, picture: string): Phaser.GameObjects.Container {
    const head = this.scene.add.graphics();
    head.lineStyle(3, 0x12030a, 1);
    head.fillStyle(color, 1);
    head.fillTriangle(22, 0, -6, -15, -6, 15);
    head.strokeTriangle(22, 0, -6, -15, -6, 15);
    const parts: Phaser.GameObjects.GameObject[] = [head];
    if (picture) parts.push(this.scene.add.text(0, 0, picture, { fontSize: '22px' }).setOrigin(0.5));
    return this.scene.add.container(0, 0, parts).setDepth(DEPTH - 1).setVisible(false);
  }

  private placeArrow(arrow: Phaser.GameObjects.Container, at: EdgeArrow | null): void {
    arrow.setVisible(at !== null);
    if (!at) return;
    arrow.setPosition(at.x, at.y);
    (arrow.list[0] as Phaser.GameObjects.Graphics).setRotation(at.angle);
    // The picture sits behind the point, toward the middle of the screen.
    const picture = arrow.list[1] as Phaser.GameObjects.Text | undefined;
    picture?.setPosition(-Math.cos(at.angle) * 24, -Math.sin(at.angle) * 24);
  }

  private layout(width: number, height: number): void {
    const key = `${width}x${height}`;
    if (key === this.laidOutFor) return;
    this.laidOutFor = key;
    this.caption.setWordWrapWidth(width - 48);
    this.banner.setWordWrapWidth(width - 32);
    this.title.setFontSize(Math.round(Math.min(76, Math.max(34, width * 0.1))));
  }

  update(view: ChaseView, arrows: { devil: EdgeArrow | null; spot: EdgeArrow | null }, dt: number): void {
    const { width, height } = this.scene.scale;
    this.layout(width, height);
    const cutscene = view.stage === 'cutscene';

    this.letterbox = cutscene ? 1 : Math.max(0, this.letterbox - dt * 2.5);
    const bar = Math.round(height * BAR_SHARE);
    const [top, bottom] = this.bars;
    top.setSize(width, bar * this.letterbox).setPosition(0, 0).setVisible(this.letterbox > 0);
    bottom.setSize(width, bar * this.letterbox).setPosition(0, height).setVisible(this.letterbox > 0);
    this.skip.setVisible(cutscene).setPosition(width - this.skip.width / 2 - 14, Math.max(26, bar / 2));

    this.caption.setVisible(view.caption !== null);
    if (view.caption) this.caption.setText(blobChaseCaption(view.caption)).setPosition(width / 2, height - bar - 36);

    this.title
      .setVisible(view.title > 0)
      .setAlpha(view.title)
      .setScale(1.6 - 0.6 * view.title)
      .setPosition(width / 2, bar + Math.max(44, height * 0.1));

    const id = bannerFor(view);
    this.banner.setVisible(id !== null);
    if (id) {
      if (id !== this.shownBanner) this.banner.setText(blobChaseBanner(id)).setColor(BANNER_COLORS[id]);
      // The urgent ones throb.
      const urgent = id === 'roar' || id === 'hunt';
      this.banner.setScale(urgent ? 1 + Math.abs(Math.sin(this.scene.time.now / 160)) * 0.08 : 1);
      this.banner.setPosition(width / 2, Math.max(156, height * 0.2));
    }
    this.shownBanner = id;

    this.placeArrow(this.devilArrow, arrows.devil);
    this.placeArrow(this.spotArrow, arrows.spot);
  }

  destroy(): void {
    const keyboard = this.scene.input.keyboard;
    keyboard?.off('keydown-ENTER', this.onKey, this);
    keyboard?.off('keydown-SPACE', this.onKey, this);
    keyboard?.off('keydown-ESC', this.onKey, this);
    for (const item of [...this.bars, this.caption, this.title, this.banner, this.skip, this.devilArrow, this.spotArrow]) {
      item.destroy();
    }
  }
}
