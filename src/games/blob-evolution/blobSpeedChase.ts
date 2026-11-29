/**
 * Blob Evolution — one game of Speed Chase: the cutscene, then the chase, then its finale.
 * It owns everything the mode puts in the 3D scene, drives the camera and turns the sky red,
 * and `dispose` puts the scene back as it found it. No Phaser: the scene shows the words.
 *
 * Called by: src/games/blob-evolution/BlobEvolutionScene.ts; blobChaseHud.ts reads its view
 * Tested by: blobSpeedChase.test.ts
 */
import * as THREE from 'three';
import {
  type AngelAscension,
  clearAscension,
  disposeBlob,
  followCamera,
  makeBlob,
  poseBlob,
  startAscension,
  updateAscension,
} from './blobArt';
import { type DevilModel, type HideoutModel, makeBurst, makeDevilBlob, makeHideoutModel, makeShadow, makeYouMarker } from './blobChaseArt';
import {
  type ChaseBlob,
  type ChaseState,
  DEVIL_RADIUS,
  DEVIL_START,
  type DevilPhase,
  HIDEOUT_RADIUS,
  type Random,
  aliveCount,
  createChase,
  stepChase,
} from './blobChaseRules';
import { CUTSCENE, type CameraPose, type CutsceneCaption, cutsceneFrame } from './blobCutscene';
import { disposeModel } from './blobObstacleArt';
import { ANGEL_STAGE, PLAYER_START_STAGE } from './blobRules';

export type ChaseStage = 'cutscene' | 'chase' | 'finale' | 'done';

/** What just happened, for sounds and panels. */
export type ChaseCue =
  | 'omen'
  | 'land'
  | 'devilRoar'
  | 'go'
  | 'roar'
  | 'hunt'
  | 'rest'
  | 'hid'
  | 'caught'
  | 'won'
  | 'lost'
  | 'done';

/** How things stand, for the words on screen. */
export interface ChaseView {
  stage: ChaseStage;
  phase: DevilPhase;
  hidden: boolean;
  left: number;
  total: number;
  /** Open spots nobody is in. */
  freeSpots: number;
  /** True until the first roar. */
  headStart: boolean;
  caption: CutsceneCaption | null;
  /** 0 to 1: how far the cutscene's title has come in. */
  title: number;
}

/** The chase is seen from further back than classic play, to show more spots. */
export const CHASE_ZOOM = 1.3;
/** Rivals wear other stages' skins; blue is the player's. */
const RIVAL_SKINS = [0, 2, 3];
const NIGHT_OF_DREAD = new THREE.Color(0x2b0710);
const LOSE_SECONDS = 1.7;
const WIN_SECONDS = 2.8;
const CUES: readonly [number, ChaseCue][] = [
  [CUTSCENE.omen, 'omen'],
  [CUTSCENE.land, 'land'],
  [CUTSCENE.roar, 'devilRoar'],
];

export interface EdgeArrow {
  x: number;
  y: number;
  /** Radians on screen: 0 points right, a quarter turn back points up. */
  angle: number;
}

/**
 * Where to pin an arrow toward something off screen, from its projected position (-1 to 1
 * both ways; z above 1 means behind the camera). Null when it is in view.
 */
export function edgeArrow(
  projected: { x: number; y: number; z: number },
  view: { width: number; height: number; margin: number },
): EdgeArrow | null {
  const behind = projected.z > 1;
  if (!behind && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1) return null;
  const flip = behind ? -1 : 1;
  const dx = (projected.x * flip * view.width) / 2;
  const dy = (-projected.y * flip * view.height) / 2;
  if (dx === 0 && dy === 0) return null;
  const reach = Math.min(
    (view.width / 2 - view.margin) / Math.abs(dx || 1e-9),
    (view.height / 2 - view.margin) / Math.abs(dy || 1e-9),
  );
  return { x: view.width / 2 + dx * reach, y: view.height / 2 + dy * reach, angle: Math.atan2(dy, dx) };
}

export class SpeedChase {
  readonly state: ChaseState;
  stage: ChaseStage = 'cutscene';
  /** Seconds into the current stage. */
  time = 0;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly random: Random;
  /** Everything the mode adds hangs under this. */
  private readonly root = new THREE.Group();
  private readonly blobModels: (THREE.Group | null)[];
  private readonly dens: HideoutModel[];
  private readonly devil: DevilModel = makeDevilBlob(DEVIL_RADIUS);
  private readonly shadow = makeShadow(DEVIL_RADIUS);
  private readonly landing = makeBurst(DEVIL_RADIUS, 0xff8a5c);
  /** Puffs for catches, used in turn. */
  private readonly puffs = [0, 1, 2].map(() => ({ ...makeBurst(0.8, 0xff5a4a), since: Infinity }));
  private nextPuff = 0;
  private readonly marker = makeYouMarker();
  private readonly home: CameraPose;
  private readonly frame: ReturnType<typeof cutsceneFrame>;
  private readonly nightSky: THREE.Color | null;
  private readonly nightFog: THREE.Color | null;
  private dread = 0;
  private ascension: AngelAscension | null = null;
  private disposed = false;
  private readonly projected = new THREE.Vector3();

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, random: Random = Math.random) {
    this.scene = scene;
    this.camera = camera;
    this.random = random;
    this.state = createChase(random);
    this.nightSky = scene.background instanceof THREE.Color ? scene.background.clone() : null;
    this.nightFog = scene.fog ? scene.fog.color.clone() : null;

    const [player] = this.state.blobs;
    this.home = {
      camera: { x: player.x + 1.5 * CHASE_ZOOM, y: 15.5 * CHASE_ZOOM, z: player.z + 19.5 * CHASE_ZOOM },
      look: { x: player.x, y: 0, z: player.z },
    };
    this.frame = cutsceneFrame(0, DEVIL_START, this.home);

    this.blobModels = this.state.blobs.map((_, i) => makeBlob(i === 0 ? PLAYER_START_STAGE : RIVAL_SKINS[i % RIVAL_SKINS.length]));
    this.dens = this.state.hideouts.map(() => makeHideoutModel(HIDEOUT_RADIUS));
    for (const model of this.blobModels) if (model) this.root.add(model);
    for (const den of this.dens) this.root.add(den.group);
    this.root.add(this.devil.group, this.shadow.group, this.landing.group, this.marker.group);
    for (const puff of this.puffs) this.root.add(puff.group);
    this.devil.group.visible = false;
    this.marker.group.visible = false;
    scene.add(this.root);
  }

  view(): ChaseView {
    const { state } = this;
    let freeSpots = 0;
    for (let i = 0; i < state.hideouts.length; i++) if (state.hideouts[i].open && !state.hideouts[i].owner) freeSpots++;
    const inCutscene = this.stage === 'cutscene';
    return {
      stage: this.stage,
      phase: state.devil.phase,
      hidden: state.blobs[0].hideout !== null,
      left: aliveCount(state),
      total: state.blobs.length,
      freeSpots,
      headStart: state.devil.hunts === 0 && state.devil.phase === 'rest',
      caption: inCutscene ? this.frame.caption : null,
      title: inCutscene ? this.frame.title : 0,
    };
  }

  /** Let `dt` seconds pass, with the player steering `input`. */
  update(dt: number, input: { x: number; z: number }): ChaseCue[] {
    const cues: ChaseCue[] = [];
    if (this.disposed || this.stage === 'done' || !Number.isFinite(dt) || dt <= 0) return cues;

    if (this.stage === 'cutscene') {
      const before = this.time;
      this.time += dt;
      for (const [at, cue] of CUES) if (before < at && this.time >= at) cues.push(cue);
      cutsceneFrame(this.time, DEVIL_START, this.home, this.frame);
      if (this.time >= CUTSCENE.end) {
        this.begin();
        cues.push('go');
      }
      return cues;
    }

    this.time += dt;
    if (this.stage === 'finale') {
      if (this.time >= (this.state.outcome?.won ? WIN_SECONDS : LOSE_SECONDS)) {
        this.stage = 'done';
        cues.push('done');
      }
      return cues;
    }

    for (const event of stepChase(this.state, dt, input, this.random)) {
      if (event.type === 'hid') {
        if (event.blob.id === 0) cues.push('hid');
      } else if (event.type === 'caught') {
        this.eat(event.blob);
        cues.push('caught');
      } else {
        cues.push(event.type);
      }
    }
    const { outcome } = this.state;
    if (outcome) {
      this.stage = 'finale';
      this.time = 0;
      if (outcome.won) this.ascend();
      cues.push(outcome.won ? 'won' : 'lost');
    }
    return cues;
  }

  /** Straight from the cutscene to play. */
  skip(): void {
    if (this.stage === 'cutscene') this.begin();
  }

  private begin(): void {
    this.stage = 'chase';
    this.time = 0;
    const { camera, look } = this.home;
    this.camera.position.set(camera.x, camera.y, camera.z);
    this.camera.lookAt(look.x, look.y, look.z);
  }

  private eat(blob: ChaseBlob): void {
    const puff = this.puffs[this.nextPuff];
    this.nextPuff = (this.nextPuff + 1) % this.puffs.length;
    puff.since = 0;
    puff.group.position.set(blob.x, 0, blob.z);
    this.removeModel(blob.id);
  }

  private removeModel(index: number): void {
    const model = this.blobModels[index];
    if (!model) return;
    this.root.remove(model);
    disposeBlob(model);
    this.blobModels[index] = null;
  }

  /** The last blob standing becomes the Angel. */
  private ascend(): void {
    this.removeModel(0);
    const angel = makeBlob(ANGEL_STAGE);
    const [player] = this.state.blobs;
    angel.position.set(player.x, player.radius, player.z);
    angel.scale.setScalar(player.radius);
    this.root.add(angel);
    this.blobModels[0] = angel;
    this.ascension = startAscension(this.scene, angel, 0);
  }

  /** Pose everything and aim the camera. `t` is the render clock; draws nothing itself. */
  render(t: number, dt: number): void {
    if (this.disposed) return;
    for (const puff of this.puffs) {
      puff.pose(puff.since);
      puff.since += dt;
    }
    this.dens.forEach((den, i) => den.pose(this.state.hideouts[i], t));
    if (this.stage === 'cutscene') this.renderCutscene(t);
    else this.renderChase(t, dt);
  }

  private tintSky(): void {
    if (this.nightSky && this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.nightSky).lerp(NIGHT_OF_DREAD, this.dread);
    }
    if (this.nightFog && this.scene.fog) this.scene.fog.color.copy(this.nightFog).lerp(NIGHT_OF_DREAD, this.dread);
  }

  private renderCutscene(t: number): void {
    const frame = this.frame;
    this.dread = frame.dread;
    this.tintSky();

    this.devil.group.visible = frame.devilShown;
    this.devil.pose({ x: DEVIL_START.x, z: DEVIL_START.z, vx: 0, vz: 0 }, 'roar', t, frame.devilHeight, frame.mouth);
    this.shadow.pose(frame.sinceLanding < 0 ? frame.shadow : 0);
    this.shadow.group.position.set(DEVIL_START.x, 0, DEVIL_START.z);
    this.landing.group.position.set(DEVIL_START.x, 0, DEVIL_START.z);
    this.landing.pose(frame.sinceLanding);

    // The blobs bob about, turn to the shaking ground and jump as it lands.
    const hop = frame.sinceLanding >= 0 ? Math.abs(Math.sin(frame.sinceLanding * 9)) * Math.exp(-frame.sinceLanding * 3) : 0;
    this.state.blobs.forEach((blob, i) => {
      const model = this.blobModels[i];
      if (!model) return;
      const facing = frame.dread > 0.2 ? Math.atan2(DEVIL_START.x - blob.x, DEVIL_START.z - blob.z) : blob.facing;
      poseBlob(model, { x: blob.x, z: blob.z, radius: blob.radius, facing }, t, i * 1.7, i === 0);
      model.position.y += hop * 1.4;
    });
    this.marker.group.visible = frame.caption === 'rules';
    this.marker.pose(this.state.blobs[0].x, this.state.blobs[0].z, t);

    const shake = frame.shake;
    this.camera.position.set(
      frame.camera.x + Math.sin(t * 71) * shake * 0.5,
      frame.camera.y + Math.sin(t * 93) * shake * 0.5,
      frame.camera.z,
    );
    this.camera.lookAt(frame.look.x, frame.look.y, frame.look.z);
  }

  private renderChase(t: number, dt: number): void {
    const { state } = this;
    const { devil } = state;
    const [player] = state.blobs;
    const won = state.outcome?.won === true;

    // The sky says how safe it is.
    const wanted = won ? 0 : devil.phase === 'rest' ? 0.35 : devil.phase === 'roar' ? 0.75 : 1;
    this.dread += (wanted - this.dread) * Math.min(1, dt * 3);
    this.tintSky();

    this.shadow.pose(0);
    this.landing.pose(-1);
    this.devil.group.visible = !(won && this.time > 1.3);
    // Beaten, it sinks back into the ground.
    const lost = state.outcome?.won === false;
    this.devil.pose(devil, won ? 'rest' : lost ? 'chomp' : devil.phase, t, won ? -this.time * DEVIL_RADIUS * 1.5 : 0);

    for (let i = 0; i < state.blobs.length; i++) {
      const blob = state.blobs[i];
      const model = this.blobModels[i];
      if (!model) continue;
      model.visible = blob.alive;
      if (!blob.alive || (won && i === 0)) continue;
      poseBlob(model, blob, t, i * 1.7, i === 0);
      if (blob.hideout) {
        // Ducked down inside, peeking out.
        model.position.y -= blob.radius * 0.42;
        model.scale.multiplyScalar(0.8);
      }
    }
    this.marker.group.visible = player.alive && !state.outcome;
    this.marker.pose(player.x, player.z, t);

    const angel = this.blobModels[0];
    if (this.ascension && angel) {
      updateAscension(this.ascension, angel, player, this.camera, this.time * 1000, t);
      return;
    }
    followCamera(this.camera, player.x, player.z, dt, 0, CHASE_ZOOM);
  }

  /** Arrows toward the devil, and toward the nearest free spot, when they are off screen. */
  arrows(width: number, height: number): { devil: EdgeArrow | null; spot: EdgeArrow | null } {
    const none = { devil: null, spot: null };
    if (this.stage !== 'chase') return none;
    this.camera.updateMatrixWorld();
    const view = { width, height, margin: 34 };
    const pin = (x: number, y: number, z: number) => edgeArrow(this.projected.set(x, y, z).project(this.camera), view);

    const { devil, hideouts, blobs } = this.state;
    const [player] = blobs;
    let spot: EdgeArrow | null = null;
    if (!player.hideout) {
      let best = Infinity;
      let nearest: (typeof hideouts)[number] | null = null;
      for (const den of hideouts) {
        const d = Math.hypot(den.x - player.x, den.z - player.z);
        if (den.open && !den.owner && d < best) {
          best = d;
          nearest = den;
        }
      }
      if (nearest) spot = pin(nearest.x, 1, nearest.z);
    }
    return { devil: pin(devil.x, DEVIL_RADIUS, devil.z), spot };
  }

  /** Free everything the mode made and give the night its colour back. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearAscension(this.scene, this.ascension);
    this.ascension = null;
    this.scene.remove(this.root);
    disposeModel(this.devil.group);
    for (const den of this.dens) disposeModel(den.group);
    disposeModel(this.shadow.group);
    disposeModel(this.landing.group);
    disposeModel(this.marker.group);
    for (const puff of this.puffs) disposeModel(puff.group);
    // Blobs share their skins, which stay, so they are freed their own way.
    for (let i = 0; i < this.blobModels.length; i++) this.removeModel(i);
    this.dread = 0;
    this.tintSky();
  }
}
