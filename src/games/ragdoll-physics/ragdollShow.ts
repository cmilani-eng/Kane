/**
 * Ragdoll Physics — turns what the simulation reports into what you see and hear.
 *
 * Called by: RagdollPhysicsScene.ts
 */
import { t } from '../../i18n';
import { BALLOON_COLORS } from './ragdollArt';
import type { RagdollEffects } from './ragdollEffects';
import type { Ref, SimEvent } from './ragdollEntities';
import { add, fromAngle, rotate, scale, sub, toWorld } from './ragdollMatter';
import type { RagdollSounds } from './ragdollSounds';
import type { RagdollWorld } from './ragdollWorld';

/** So that a heap of dummies does not shout over itself. */
const WORD_GAP_MS = 650;
const TRAIL_EVERY_MS = 45;
const HEAVY = 10;

const isFigure = (ref: Ref): boolean => ref.kind === 'figure';

const ZAPS = {
  bolt: { color: 0xd58bff, css: '#e3b8ff' },
  ice: { color: 0x9fe8ff, css: '#c9f3ff' },
  water: { color: 0x4fb0ff, css: '#9fe4ff' },
  lasso: { color: 0xe0a860, css: '#ffdca0' },
};

export class RagdollShow {
  private readonly effects: RagdollEffects;
  private readonly sounds: RagdollSounds;
  private readonly lastWord = new Map<string, number>();
  private sinceTrail = 0;

  constructor(effects: RagdollEffects, sounds: RagdollSounds) {
    this.effects = effects;
    this.sounds = sounds;
  }

  /** True at most once every `WORD_GAP_MS` for each word. */
  private mayShout(word: string): boolean {
    const now = performance.now();
    if (now - (this.lastWord.get(word) ?? -1e9) < WORD_GAP_MS) return false;
    this.lastWord.set(word, now);
    return true;
  }

  play(events: readonly SimEvent[]): void {
    for (const event of events) this.one(event);
  }

  private knock(event: Extract<SimEvent, { type: 'impact' }>): void {
    if (event.speed < 2.6) return;
    this.sounds.thud(event.speed, event.mass);
    if (event.speed >= 6) this.effects.dust(event.at, Math.min(9, Math.round(event.speed / 2.4)), event.speed / 11);
    if (event.mass >= HEAVY && event.speed >= 4.5) {
      this.effects.shake(event.speed * 0.8);
      this.effects.dust(event.at, 12, 1.7);
      if (this.mayShout('thud')) this.effects.word(add(event.at, { x: 0, y: -34 }), t('ragdoll.fx.thud'), '#ffffff', 30);
    } else if (event.speed >= 11.5 && (isFigure(event.a) || isFigure(event.b))) {
      this.effects.stars(event.at, 6);
      if (event.speed >= 15) this.effects.shake(event.speed * 0.35);
      if (this.mayShout('bonk')) this.effects.word(add(event.at, { x: 0, y: -26 }), t('ragdoll.fx.bonk'));
    }
  }

  private one(event: SimEvent): void {
    if (event.type === 'impact') {
      this.knock(event);
    } else if (event.type === 'bounce' && event.gadget === 'bumper') {
      this.sounds.ding();
      this.effects.ring(event.at, 46, 0xffe06a);
      if (this.mayShout('ding')) this.effects.word(add(event.at, { x: 0, y: -34 }), t('ragdoll.fx.ding'), '#ffe06a');
    } else if (event.type === 'bounce') {
      this.sounds.boing(event.speed);
      if (event.gadget === 'spring') {
        this.effects.dust(event.at, 6);
        if (this.mayShout('boing')) this.effects.word(add(event.at, { x: 0, y: -40 }), t('ragdoll.fx.boing'), '#9dff6a');
      } else if (event.speed >= 9 && this.mayShout('boing')) {
        this.effects.word(add(event.at, { x: 0, y: -40 }), t('ragdoll.fx.boing'), '#9dff6a');
      }
    } else if (event.type === 'fired') {
      this.sounds.cannon();
      this.effects.smoke(event.at, 14, scale(fromAngle(event.angle), 0.12));
      this.effects.confetti(event.at, 14);
      this.effects.shake(8);
      const word = event.target?.kind === 'figure' ? t('ragdoll.fx.fired') : t('ragdoll.fx.pop');
      this.effects.word(add(event.at, { x: 0, y: -40 }), word, '#ffb3e6', 30);
    } else if (event.type === 'boom') {
      this.sounds.boom();
      this.effects.ring(event.at, 190);
      this.effects.ring(event.at, 120, 0xffd23f);
      this.effects.smoke(event.at, 16);
      this.effects.confetti(event.at, 36);
      this.effects.stars(event.at, 9);
      this.effects.shake(13);
      this.effects.word(add(event.at, { x: 0, y: -36 }), t('ragdoll.fx.poof'), '#ffe06a', 40);
    } else if (event.type === 'died') {
      this.sounds.farewell();
      this.effects.ghost(event.at);
      this.effects.word(add(event.at, { x: 0, y: -52 }), t('ragdoll.fx.bye'), '#dfe8ff', 24);
    } else if (event.type === 'wave') {
      this.sounds.wave();
      this.effects.shake(12);
    } else if (event.type === 'erupt') {
      this.sounds.rumble();
      this.effects.shake(14);
      this.effects.word(add(event.at, { x: 0, y: -170 }), t('ragdoll.fx.erupt'), '#ffb04a', 46);
    } else if (event.type === 'spout') {
      this.sounds.spout();
      this.effects.shake(8);
      this.effects.smoke(event.at, 5);
    } else if (event.type === 'storm') {
      const hole = event.what === 'hole';
      if (hole) this.sounds.suck();
      else this.sounds.gale();
      this.effects.shake(10);
      this.effects.word(event.at, t(`ragdoll.fx.${event.what}`), hole ? '#d9b8ff' : '#bfe9ff', 46);
    } else if (event.type === 'splash') {
      this.sounds.splash();
      this.effects.confetti(event.at, 16, 0x9fe4ff);
      if (this.mayShout('splash')) this.effects.word(add(event.at, { x: 0, y: -40 }), t('ragdoll.fx.splash'), '#9fe4ff', 34);
    } else if (event.type === 'hurled') {
      this.sounds.whoosh();
      this.effects.dust(event.at, 6);
      this.effects.word(add(event.at, { x: 0, y: -30 }), t('ragdoll.fx.hurled'), '#ff9aa6', 30);
    } else if (event.type === 'punch') {
      this.sounds.punch();
      this.effects.stars(event.at, 7);
      this.effects.word(add(event.at, { x: 0, y: -44 }), t('ragdoll.fx.punch'), '#ffe06a', 28);
    } else if (event.type === 'eaten') {
      this.sounds.gulp();
      this.effects.confetti(event.at, 20);
      this.effects.shake(6);
      this.effects.word(add(event.at, { x: 0, y: -50 }), t('ragdoll.fx.eaten'), '#ffb3e6', 38);
    } else if (event.type === 'trick') {
      const over = add(event.at, { x: 0, y: -40 });
      if (event.what === 'heal') {
        this.sounds.chime();
        this.effects.ring(event.at, 50, 0x7ee081);
        this.effects.word(over, t('ragdoll.fx.heal'), '#9dffb0', 26);
      } else if (event.what === 'kick') {
        this.sounds.punch();
        this.effects.word(over, t('ragdoll.fx.kick'), '#ffe06a', 28);
      } else if (event.what === 'balloon') {
        this.sounds.tie();
      } else if (event.what === 'turn') {
        this.sounds.vanish();
        this.effects.smoke(event.at, 10);
        this.effects.word(over, t('ragdoll.fx.turn'), '#b6f07a', 30);
      } else if (event.what === 'stomp') {
        this.sounds.thud(14, 8);
        this.effects.dust(event.at, 14);
        this.effects.ring(event.at, 130, 0xffb04a);
        this.effects.shake(7);
        this.effects.word(over, t('ragdoll.fx.stomp'), '#ffb04a', 32);
      } else if (event.what === 'steal') {
        this.effects.ring(event.at, 44, 0xff5d73);
      } else {
        this.sounds.beat();
        this.effects.word(event.at, '♪', '#ff8fd0', 30);
      }
    } else if (event.type === 'zap') {
      const { color, css } = ZAPS[event.what];
      if (event.what === 'water') this.sounds.splash();
      else if (event.what === 'lasso') this.sounds.whoosh();
      else this.sounds.ding();
      for (let i = 0; i <= 10; i++) this.effects.confetti(add(event.from, scale(sub(event.at, event.from), i / 10)), 2, color);
      this.effects.ring(event.at, 44, color);
      this.effects.word(add(event.at, { x: 0, y: -44 }), t(`ragdoll.fx.${event.what}`), css, 28);
    } else if (event.type === 'warp') {
      this.sounds.vanish();
      this.effects.ring(event.at, 70, 0xc59bff);
    } else if (event.type === 'pop') {
      this.sounds.pop();
      const color = Number.parseInt(BALLOON_COLORS[event.color % BALLOON_COLORS.length].slice(1), 16);
      this.effects.confetti(event.at, 12, color);
      this.effects.word(event.at, t('ragdoll.fx.pop'), '#ffffff', 21);
    } else if (event.type === 'ignite') {
      this.sounds.whoosh();
      this.effects.smoke(event.at, 6);
    } else if (event.type === 'burnout') {
      this.effects.smoke(event.at, 8);
      this.effects.confetti(event.at, 12);
    } else {
      this.effects.smoke(event.at, 5);
    }
  }

  /** The smoke left behind by burning rockets, and the fizz of fuses. */
  trails(world: RagdollWorld, ms: number): void {
    this.sinceTrail += ms;
    if (this.sinceTrail < TRAIL_EVERY_MS) return;
    this.sinceTrail = 0;
    for (const rocket of world.rockets) {
      if (rocket.fuseMs > 0) continue;
      const own = rotate(rocket.aim, rocket.body.angle);
      this.effects.smoke(add(toWorld(rocket.body, rocket.at), scale(own, -26)), 1);
    }
  }
}
