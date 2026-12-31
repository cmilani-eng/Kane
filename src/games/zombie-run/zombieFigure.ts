/**
 * Zombie Run — one cartoon zombie, drawn on a 2D canvas. The same drawing serves the field, the
 * wave banner and the Zombie Index, so a zombie looks the same wherever it is met. Each kind has
 * its own colours and one thing to know it by: the Sprinter's headband, the Buckethead's bucket,
 * the Medic's cap and so on. They pop in a puff of smoke; nothing here is gory.
 *
 * Drawn standing on (0, 0), about 120 units tall at size 1; the caller moves and scales the canvas.
 *
 * Called by: ./zombieArt.ts, ./zombieIndexArt.ts
 * Tested by: ./zombieArt.test.ts
 */
import { buildOf, type ZombieType } from './zombieKinds';

type Ctx = CanvasRenderingContext2D;

export interface FigureLook {
  /** Seconds, for the walk and the sway. */
  readonly time: number;
  /** A different number for each zombie, so a crowd does not march in step. */
  readonly seed?: number;
  /** White flash after a hit. */
  readonly hurt?: boolean;
  /** Headshots the bucket still takes: 2 whole, 1 dented, 0 gone. */
  readonly helmet?: number;
  /** A Rager that has been hit. */
  readonly raging?: boolean;
  /** One flat colour: an undiscovered kind in the index. */
  readonly silhouette?: string;
  /** Units off the ground. The canvas stays lifted afterwards, so a health bar drawn next goes up with it. */
  readonly lift?: number;
  /** Stands still: frozen, or on a card. */
  readonly still?: boolean;
}

const INK = '#1b2233';
const TAU = Math.PI * 2;
const RAINBOW = ['#ff5d5d', '#ff9a3d', '#ffe14d', '#7ed957', '#62b6ff', '#b48cff'];

function disc(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** A crawler: flat on the ground, head up, arms pulling it along. */
function drawCrawler(ctx: Ctx, skin: string, dark: string, shirt: string, plain: boolean, reach: number): void {
  ctx.fillStyle = shirt;
  box(ctx, -32, -24, 64, 22, 11);
  ctx.fillStyle = skin;
  box(ctx, -42 - reach, -12, 20, 9, 4.5);
  box(ctx, 22 + reach, -12, 20, 9, 4.5);
  ctx.fillStyle = dark;
  disc(ctx, 0, -24, 18.5);
  ctx.fillStyle = skin;
  disc(ctx, 0, -24, 17);
  if (plain) return;
  ctx.fillStyle = '#fff46b';
  disc(ctx, -7, -26, 4.6);
  disc(ctx, 7, -26, 3.6);
  ctx.fillStyle = INK;
  disc(ctx, -7, -26, 1.8);
  disc(ctx, 7, -26, 1.5);
  box(ctx, -7, -17, 14, 3.5, 1.5);
}

function drawFace(ctx: Ctx, type: ZombieType, raging: boolean): void {
  const headY = -98;
  ctx.fillStyle = '#ffffff';
  disc(ctx, -8, headY - 3, 6.5);
  disc(ctx, 8, headY - 2, 4.6);
  ctx.fillStyle = INK;
  disc(ctx, -7, headY - 2, 2.6);
  disc(ctx, 8.5, headY - 1.5, 2);
  // The mouth, with one brave tooth.
  ctx.beginPath();
  ctx.ellipse(0, headY + 10, 8.5, type === 'rainbow' ? 6 : 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-5, headY + 6.4, 3.6, 3.6);
  if (type === 'red' || type === 'magma' || type === 'yeti') {
    // Cross brows, crosser once hit.
    ctx.strokeStyle = INK;
    ctx.lineWidth = raging ? 3.4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(-15, headY - 12);
    ctx.lineTo(-3, headY - 7);
    ctx.moveTo(15, headY - 11);
    ctx.lineTo(4, headY - 6);
    ctx.stroke();
  }
}

/** The one thing each kind is known by, drawn over the finished figure. */
function drawExtras(ctx: Ctx, type: ZombieType, look: FigureLook, dark: string): void {
  const headY = -98;
  if (type === 'blue') {
    ctx.fillStyle = '#ff5d5d';
    ctx.fillRect(-20.5, headY - 13, 41, 5.5);
    box(ctx, 18, headY - 13, 12, 4, 2);
  } else if (type === 'yellow') {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-9, headY - 19);
    ctx.lineTo(-2, headY - 31);
    ctx.lineTo(3, headY - 22);
    ctx.lineTo(10, headY - 34);
    ctx.stroke();
  } else if (type === 'white' || type === 'frost') {
    // Long ears: it hops.
    ctx.fillStyle = '#f1f3f7';
    box(ctx, -13, headY - 46, 8, 30, 4);
    box(ctx, 5, headY - 46, 8, 30, 4);
    ctx.fillStyle = '#ffb3c7';
    box(ctx, -11, headY - 42, 4, 20, 2);
    box(ctx, 7, headY - 42, 4, 20, 2);
  } else if (type === 'brown') {
    ctx.fillStyle = 'rgba(170,220,90,0.8)';
    const rise = (look.time * 1.5) % 1;
    disc(ctx, -24, headY - 10 - rise * 16, 3 + rise * 2);
    disc(ctx, 25, headY - 2 - rise * 16, 2.5 + rise * 2);
  } else if (type === 'navy') {
    ctx.fillStyle = '#ffd23f';
    box(ctx, -15, -83, 30, 8, 4);
    box(ctx, 9, -81, 7, 20, 3);
  } else if (type === 'magenta' || type === 'shadow') {
    ctx.fillStyle = '#2e1a3d';
    ctx.beginPath();
    ctx.moveTo(-15, headY - 15);
    ctx.lineTo(0, headY - 46);
    ctx.lineTo(15, headY - 15);
    ctx.closePath();
    ctx.fill();
    box(ctx, -24, headY - 19, 48, 6, 3);
  } else if (type === 'orange') {
    ctx.fillStyle = '#566579';
    box(ctx, -31, -80, 18, 12, 6);
    box(ctx, 13, -80, 18, 12, 6);
  } else if (type === 'pink' || type === 'mini') {
    // A seam down the middle: it comes apart into two.
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, headY - 20);
    ctx.lineTo(0, -30);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if ((type === 'grey' || type === 'knight' || type === 'titan' || type === 'viking') && (look.helmet ?? 2) > 0) {
    // The Buckethead's bucket; on the Knight, a steel helm with a gold rim and a plume; on the Viking, a horn at each side.
    const knight = type === 'knight';
    ctx.fillStyle = knight ? '#5f7896' : '#8d99a6';
    ctx.beginPath();
    ctx.moveTo(-20, headY - 6);
    ctx.lineTo(-16, headY - 31);
    ctx.lineTo(16, headY - 31);
    ctx.lineTo(20, headY - 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = knight ? '#e0b84a' : '#c9d2dc';
    ctx.fillRect(-21.5, headY - 9, 43, 4.5);
    if (knight) {
      ctx.fillStyle = '#e2574c';
      box(ctx, -3.5, headY - 47, 7, 18, 3.5);
    }
    if (type === 'viking') {
      ctx.fillStyle = '#f3ead2';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 17, headY - 24);
        ctx.quadraticCurveTo(side * 34, headY - 24, side * 31, headY - 46);
        ctx.quadraticCurveTo(side * 25, headY - 30, side * 19, headY - 14);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (look.helmet === 1) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, headY - 30);
      ctx.lineTo(-1, headY - 22);
      ctx.lineTo(-7, headY - 17);
      ctx.lineTo(0, headY - 10);
      ctx.stroke();
    }
  } else if (type === 'teal' || type === 'surgeon') {
    ctx.fillStyle = '#ffffff';
    box(ctx, -17, headY - 29, 34, 15, 6);
    ctx.fillStyle = '#19b36b';
    ctx.fillRect(-2.5, headY - 27, 5, 11);
    ctx.fillRect(-6, headY - 24, 12, 5);
  } else if (type === 'gold') {
    ctx.fillStyle = '#fff7c2';
    for (const [x, y, r] of [[-27, -108, 3.2], [26, -70, 2.6], [-24, -42, 2.4], [22, -118, 2.8]] as const) {
      const pulse = 0.6 + 0.4 * Math.sin(look.time * 6 + x);
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2.2 * pulse);
      ctx.lineTo(x + r * 0.6, y - r * 0.6);
      ctx.lineTo(x + r * 2.2 * pulse, y);
      ctx.lineTo(x + r * 0.6, y + r * 0.6);
      ctx.lineTo(x, y + r * 2.2 * pulse);
      ctx.lineTo(x - r * 0.6, y + r * 0.6);
      ctx.lineTo(x - r * 2.2 * pulse, y);
      ctx.lineTo(x - r * 0.6, y - r * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'rainbow' || type === 'ghost') {
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(-16, headY - 17);
    ctx.lineTo(-18, headY - 34);
    ctx.lineTo(-8, headY - 25);
    ctx.lineTo(0, headY - 37);
    ctx.lineTo(8, headY - 25);
    ctx.lineTo(18, headY - 34);
    ctx.lineTo(16, headY - 17);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'ninja') {
    // A mask up to the eyes, and a headband with its tails flying.
    ctx.fillStyle = '#14151c';
    ctx.beginPath();
    ctx.arc(0, headY, 21.5, 0.25, Math.PI - 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-20.5, headY - 15, 41, 5.5);
    box(ctx, 18, headY - 17, 15, 4, 2);
    box(ctx, 18, headY - 11, 11, 4, 2);
  } else if (type === 'vampire') {
    // Slicked hair to a point, two fangs and a bow tie.
    ctx.fillStyle = '#14151c';
    ctx.beginPath();
    ctx.arc(0, headY, 21.5, Math.PI + 0.3, TAU - 0.3);
    ctx.lineTo(0, headY - 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const x of [-6, 2]) {
      ctx.beginPath();
      ctx.moveTo(x, headY + 8);
      ctx.lineTo(x + 2, headY + 16);
      ctx.lineTo(x + 4, headY + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#14151c';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -74);
      ctx.lineTo(side * 11, -80);
      ctx.lineTo(side * 11, -68);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'robot') {
    // An aerial with a blinking light, and a bolt at each side of the head.
    ctx.fillStyle = dark;
    ctx.fillRect(-1.5, headY - 37, 3, 17);
    disc(ctx, -23, headY, 5);
    disc(ctx, 23, headY, 5);
    ctx.fillStyle = Math.sin(look.time * 8) > 0 ? '#ff5d5d' : '#7a2a2a';
    disc(ctx, 0, headY - 39, 4.5);
  } else if (type === 'clown') {
    // A red nose, and a puff of curly hair at each side.
    ctx.fillStyle = dark;
    for (const side of [-1, 1]) {
      disc(ctx, side * 24, headY - 8, 9);
      disc(ctx, side * 19, headY - 20, 7);
    }
    ctx.fillStyle = '#ff4f4f';
    disc(ctx, 0, headY + 3, 5.5);
  } else if (type === 'pinata') {
    // Party stripes down the shirt and a cone hat.
    ['#ffe14d', '#62b6ff', '#ffffff'].forEach((colour, i) => {
      ctx.fillStyle = colour;
      ctx.fillRect(-17, -72 + i * 14, 34, 6);
    });
    ctx.fillStyle = '#7a4fd0';
    ctx.beginPath();
    ctx.moveTo(-12, headY - 17);
    ctx.lineTo(0, headY - 46);
    ctx.lineTo(12, headY - 17);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe14d';
    disc(ctx, 0, headY - 47, 4.5);
  } else if (type === 'jelly') {
    // A wobbling jelly on its head, with a cherry on top.
    const wobble = Math.sin(look.time * 6) * 2.5;
    ctx.fillStyle = 'rgba(255,190,215,0.85)';
    ctx.beginPath();
    ctx.moveTo(-19, headY - 14);
    ctx.quadraticCurveTo(-17 + wobble, headY - 44, wobble, headY - 44);
    ctx.quadraticCurveTo(17 + wobble, headY - 44, 19, headY - 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d6392e';
    disc(ctx, wobble, headY - 47, 5);
  } else if (type === 'disco') {
    // Big hair, and dark glasses over the eyes.
    ctx.fillStyle = dark;
    for (const [x, up, r] of [[0, 30, 17], [-16, 22, 13], [16, 22, 13], [-25, 8, 10], [25, 8, 10]] as const) disc(ctx, x, headY - up, r);
    ctx.fillStyle = INK;
    box(ctx, -16, headY - 9, 14, 10, 4);
    box(ctx, 2, headY - 9, 14, 10, 4);
    ctx.fillRect(-3, headY - 6, 6, 2.5);
    ctx.fillStyle = '#ffd23f';
    disc(ctx, 0, headY - 33, 3.5);
  } else if (type === 'twister') {
    // A little whirlwind for a hat, turning.
    ctx.fillStyle = '#e8f1ff';
    [[22, 17], [30, 12], [37, 8], [43, 4.5]].forEach(([up, half], i) => {
      ctx.beginPath();
      ctx.ellipse(Math.sin(look.time * 5 + i) * 3, headY - up, half, 3.4, 0, 0, TAU);
      ctx.fill();
    });
  } else if (type === 'wizard') {
    // A pointed hat with a star on it, and a long white beard.
    ctx.fillStyle = dark;
    box(ctx, -27, headY - 21, 54, 6, 3);
    ctx.beginPath();
    ctx.moveTo(-17, headY - 18);
    ctx.lineTo(5, headY - 62);
    ctx.lineTo(17, headY - 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    disc(ctx, 3, headY - 34, 4.5);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-13, headY + 15);
    ctx.lineTo(0, headY + 44);
    ctx.lineTo(13, headY + 15);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'fairy') {
    // A wing at each shoulder, beating, and a flower in its hair.
    const beat = 0.75 + 0.25 * Math.sin(look.time * 14);
    ctx.fillStyle = 'rgba(190,240,255,0.7)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * (20 + 15 * beat), -72, 15 * beat, 21, side * 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) disc(ctx, -12 + Math.cos((i * TAU) / 5) * 5, headY - 19 + Math.sin((i * TAU) / 5) * 5, 3.4);
    ctx.fillStyle = '#ffd23f';
    disc(ctx, -12, headY - 19, 3);
  } else if (type === 'cowboy') {
    // A wide brown hat, and a red neckerchief.
    ctx.fillStyle = '#8a5a2b';
    box(ctx, -32, headY - 20, 64, 6, 3);
    box(ctx, -15, headY - 38, 30, 20, 6);
    ctx.fillStyle = '#5b3a1a';
    ctx.fillRect(-15, headY - 25, 30, 4);
    ctx.fillStyle = '#d6392e';
    ctx.beginPath();
    ctx.moveTo(-13, -76);
    ctx.lineTo(13, -76);
    ctx.lineTo(0, -60);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'pirate') {
    // A red bandana knotted at the side, and a patch over one eye.
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.arc(0, headY, 21.5, Math.PI + 0.25, TAU - 0.25);
    ctx.closePath();
    ctx.fill();
    disc(ctx, 22, headY - 8, 4.5);
    box(ctx, 21, headY - 6, 5, 14, 2);
    ctx.fillStyle = '#14151c';
    disc(ctx, -8, headY - 3, 7.5);
  } else if (type === 'astronaut') {
    // A glass bubble over the head, and a control panel on the chest.
    ctx.fillStyle = 'rgba(170,215,255,0.25)';
    disc(ctx, 0, headY, 28);
    ctx.strokeStyle = '#eef6ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, headY, 28, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, headY, 22, Math.PI + 0.5, Math.PI + 1.2);
    ctx.stroke();
    ctx.fillStyle = '#3d6fb8';
    box(ctx, -9, -72, 18, 12, 3);
    ctx.fillStyle = '#ff5d5d';
    disc(ctx, -4, -66, 2.2);
    ctx.fillStyle = '#ffd23f';
    disc(ctx, 4, -66, 2.2);
  } else if (type === 'chef') {
    // A tall white hat, and a curly moustache.
    ctx.fillStyle = '#ffffff';
    box(ctx, -13, headY - 36, 26, 20, 3);
    disc(ctx, -11, headY - 38, 9);
    disc(ctx, 0, headY - 42, 10);
    disc(ctx, 11, headY - 38, 9);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, headY + 3);
    ctx.quadraticCurveTo(-8, headY + 8, -15, headY + 1);
    ctx.moveTo(0, headY + 3);
    ctx.quadraticCurveTo(8, headY + 8, 15, headY + 1);
    ctx.stroke();
  } else if (type === 'magma' || type === 'yeti') {
    // Two horns, and steam once it has been hit.
    ctx.fillStyle = dark;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 9, headY - 18);
      ctx.lineTo(side * 21, headY - 36);
      ctx.lineTo(side * 19, headY - 10);
      ctx.closePath();
      ctx.fill();
    }
    if (look.raging) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      const puff = (look.time * 2) % 1;
      disc(ctx, -27, headY - 8 - puff * 14, 3 + puff * 3);
      disc(ctx, 27, headY - 8 - puff * 14, 3 + puff * 3);
    }
  } else if (type === 'red' && look.raging) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const puff = (look.time * 2) % 1;
    disc(ctx, -25, headY - 8 - puff * 14, 3 + puff * 3);
    disc(ctx, 25, headY - 8 - puff * 14, 3 + puff * 3);
  }
}

export function drawZombie(ctx: Ctx, type: ZombieType, look: FigureLook): void {
  const build = buildOf(type);
  const plain = look.silhouette !== undefined;
  const flash = look.hurt === true && !plain;
  const skin = look.silhouette ?? (flash ? '#ffffff' : build.skin);
  const dark = look.silhouette ?? build.dark;
  const shirt = look.silhouette ?? (flash ? '#ffffff' : build.shirt);
  const legs = look.silhouette ?? '#39405a';
  const beat = look.still ? 0 : look.time * (4 + build.speed * 50) + (look.seed ?? 0) * 1.7;
  const step = Math.sin(beat);

  if (!plain) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, build.trick === 'crawl' ? 40 : 27, 7, 0, 0, TAU);
    ctx.fill();
  }
  if (look.lift) ctx.translate(0, -look.lift);
  if (build.trick === 'crawl') {
    drawCrawler(ctx, skin, dark, shirt, plain, step * 5);
    return;
  }

  ctx.save();
  // A lurch from side to side as it walks.
  ctx.rotate(step * 0.045);
  const bob = Math.abs(step) * 2.5;
  ctx.translate(0, -bob);

  if (build.trick === 'fade') {
    // No legs: a ragged hem that floats.
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.moveTo(-22, -34);
    for (let i = 0; i <= 4; i++) ctx.lineTo(-22 + i * 11, i % 2 === 0 ? -6 + step * 3 : -16);
    ctx.lineTo(22, -34);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = legs;
    box(ctx, -14, -32 + Math.max(0, step) * 5, 11, 32 - Math.max(0, step) * 5 + bob, 4);
    box(ctx, 3, -32 + Math.max(0, -step) * 5, 11, 32 - Math.max(0, -step) * 5 + bob, 4);
  }

  const wide = type === 'orange' || type === 'rainbow' ? 28 : 22;
  ctx.fillStyle = shirt;
  box(ctx, -wide, -80, wide * 2, 52, 10);
  if (type === 'rainbow' && !plain && !flash) {
    RAINBOW.forEach((colour, i) => {
      ctx.fillStyle = colour;
      ctx.fillRect(-wide, -76 + i * 7.4, wide * 2, 7.4);
    });
  }
  // Arms held out in front, the way zombies do.
  ctx.fillStyle = skin;
  box(ctx, -wide - 7, -76, 11, 34 + step * 3, 5.5);
  box(ctx, wide - 4, -76, 11, 34 - step * 3, 5.5);
  ctx.fillStyle = dark;
  disc(ctx, -wide - 1.5, -41 + step * 3, 6.5);
  disc(ctx, wide + 1.5, -41 - step * 3, 6.5);

  ctx.fillStyle = dark;
  disc(ctx, 0, -98, 22.5);
  ctx.fillStyle = skin;
  disc(ctx, 0, -98, 21);
  if (!plain) {
    ctx.fillStyle = dark;
    // A tuft of hair and two ears.
    ctx.beginPath();
    ctx.moveTo(-10, -116);
    ctx.lineTo(-5, -126);
    ctx.lineTo(-1, -118);
    ctx.lineTo(5, -127);
    ctx.lineTo(9, -116);
    ctx.closePath();
    ctx.fill();
    disc(ctx, -21, -98, 4);
    disc(ctx, 21, -98, 4);
    drawFace(ctx, type, look.raging === true);
  }
  if (!plain) drawExtras(ctx, type, look, dark);
  ctx.restore();
}
