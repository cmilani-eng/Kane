/** How experiments earn stars and goals, fed with made-up flights. */
import { describe, expect, it } from 'vitest';
import type { FigureView, Observation, Ref, SimEvent, Surface } from './ragdollEntities';
import { AIR, KNOCK, LIFT_OFF_MS, Referee, SPIN_RADIANS } from './ragdollReferee';
import { GOAL_IDS, rewardFor, type GoalId } from './ragdollRules';

const FRAME = 1000 / 60;

const dummy = (patch: Partial<FigureView> = {}): FigureView => ({
  id: 1,
  x: 400,
  y: 300,
  angle: 0,
  speed: 0,
  touching: new Set<Surface>(['floor']),
  inWind: false,
  held: false,
  roped: false,
  balloons: 0,
  rocket: false,
  upright: false,
  ...patch,
});

const flying = (patch: Partial<FigureView> = {}): FigureView => dummy({ touching: new Set(), ...patch });

const room = (figures: FigureView[] = [], magnetStuck = 0): Observation => ({ width: 1000, height: 600, figures, magnetStuck });

const floor: Ref = { kind: 'room', side: 'floor' };
const knock = (speed: number, other: Ref = floor, id = 1): SimEvent => ({
  type: 'impact',
  at: { x: 10, y: 10 },
  speed,
  mass: 5,
  a: { kind: 'figure', id },
  b: other,
});

/** Judges the same view for a stretch of time and returns every award. */
function hold(referee: Referee, view: FigureView, ms: number, gravity = 1) {
  const awards = [];
  for (let t = 0; t < ms; t += FRAME) awards.push(...referee.judge([], room([view]), FRAME, gravity));
  return awards;
}

const goalsIn = (awards: { goal?: GoalId }[]): GoalId[] => awards.flatMap((award) => (award.goal ? [award.goal] : []));
const loose = (awards: { stars: number; goal?: GoalId }[]): number =>
  awards.filter((a) => !a.goal).reduce((sum, a) => sum + a.stars, 0);

/** A referee for whom every goal is already done, so that only plain stars are paid. */
const noGoals = (): Referee => new Referee(GOAL_IDS);

describe('knocks', () => {
  it('pays nothing for a soft one and more for a harder one, up to a ceiling', () => {
    const pays = (speed: number) => loose(noGoals().judge([knock(speed)], room([dummy()]), FRAME, 1));
    expect(pays(KNOCK.least - 0.5)).toBe(0);
    expect(pays(8)).toBeGreaterThan(0);
    expect(pays(14)).toBeGreaterThan(pays(8));
    expect(pays(40)).toBe(KNOCK.most);
  });

  it('pays one dummy only every half second', () => {
    const referee = noGoals();
    expect(loose(referee.judge([knock(10)], room([dummy()]), FRAME, 1))).toBeGreaterThan(0);
    expect(loose(referee.judge([knock(10)], room([dummy()]), FRAME, 1))).toBe(0);
    hold(referee, dummy(), KNOCK.everyMs);
    expect(loose(referee.judge([knock(10)], room([dummy()]), FRAME, 1))).toBeGreaterThan(0);
  });

  it('shares one purse, so a heap of dummies cannot earn without limit', () => {
    const referee = noGoals();
    const crowd = Array.from({ length: 8 }, (_, i) => dummy({ id: i + 1 }));
    const storm = crowd.map((view) => knock(40, floor, view.id));
    expect(loose(referee.judge(storm, room(crowd), FRAME, 1))).toBe(KNOCK.purse);
    let earned = 0;
    for (let t = 0; t < 10_000; t += FRAME) earned += loose(referee.judge(storm, room(crowd), FRAME, 1));
    expect(earned).toBeLessThanOrEqual(KNOCK.refillPerSecond * 10 + KNOCK.most);
  });

  it('pays nothing while the dummy is in your hand, or just after', () => {
    const referee = noGoals();
    expect(loose(referee.judge([knock(20)], room([dummy({ held: true })]), FRAME, 1))).toBe(0);
    expect(loose(referee.judge([knock(20)], room([dummy()]), FRAME, 1))).toBe(0);
    hold(referee, dummy(), 200);
    expect(loose(referee.judge([knock(20)], room([dummy()]), FRAME, 1))).toBeGreaterThan(0);
  });

  it('ignores knocks between things that are not dummies', () => {
    const event: SimEvent = { type: 'impact', at: { x: 0, y: 0 }, speed: 20, mass: 2, a: floor, b: { kind: 'thing', id: 3, item: 'crate' } };
    expect(noGoals().judge([event], room(), FRAME, 1)).toEqual([]);
  });
});

describe('air time', () => {
  it('pays for each full second after the first, and stops after ten', () => {
    expect(loose(hold(noGoals(), flying(), AIR.freeMs + 900))).toBe(0);
    expect(loose(hold(noGoals(), flying(), AIR.freeMs + 2100))).toBe(AIR.stars * 2);
    expect(loose(hold(noGoals(), flying(), 60_000))).toBe(AIR.stars * AIR.mostSeconds);
  });

  it('keeps counting through bumps against the walls and ceiling', () => {
    const referee = new Referee();
    const awards = [
      ...hold(referee, flying(), 700),
      ...hold(referee, flying({ touching: new Set<Surface>(['ceiling']) }), 100),
      ...hold(referee, flying({ touching: new Set<Surface>(['wall']) }), 800),
    ];
    expect(goalsIn(awards)).toContain('liftoff');
  });

  it.each([
    ['touching the floor', dummy()],
    ['held', flying({ held: true })],
    ['tied to a rope', flying({ roped: true })],
    ['resting on a crate', dummy({ touching: new Set<Surface>(['object']) })],
  ])('does not count while %s', (_name, view) => {
    expect(hold(new Referee(), view, 8000)).toEqual([]);
  });

  it('does not count with gravity turned down', () => {
    expect(hold(new Referee(), flying(), 8000, 0.3)).toEqual([]);
    expect(hold(new Referee(), flying(), 8000, 0)).toEqual([]);
    expect(goalsIn(hold(new Referee(), flying(), 8000, 1.8))).toEqual(['liftoff', 'hangtime']);
  });

  it('starts again after a landing', () => {
    const referee = new Referee();
    hold(referee, flying(), LIFT_OFF_MS - 200);
    hold(referee, dummy(), 100);
    expect(hold(referee, flying(), LIFT_OFF_MS - 200)).toEqual([]);
  });
});

describe('goals', () => {
  it('pays each one its reward, once only', () => {
    const referee = new Referee();
    const first = hold(referee, flying(), LIFT_OFF_MS + 100);
    expect(first).toContainEqual(expect.objectContaining({ goal: 'liftoff', stars: rewardFor('liftoff') }));
    hold(referee, dummy(), 100);
    expect(goalsIn(hold(referee, flying(), LIFT_OFF_MS + 100))).toEqual([]);
  });

  it('knows what was done before', () => {
    expect(goalsIn(hold(new Referee(['liftoff']), flying(), LIFT_OFF_MS + 100))).toEqual([]);
  });

  it('crowd: five dummies at once', () => {
    const five = Array.from({ length: 5 }, (_, i) => dummy({ id: i }));
    expect(goalsIn(new Referee().judge([], room(five.slice(1)), FRAME, 1))).toEqual([]);
    expect(goalsIn(new Referee().judge([], room(five), FRAME, 1))).toEqual(['crowd']);
  });

  it('magnet: three things stuck to one', () => {
    expect(goalsIn(new Referee().judge([], room([], 2), FRAME, 1))).toEqual([]);
    expect(goalsIn(new Referee().judge([], room([], 3), FRAME, 1))).toEqual(['magnet']);
  });

  it('strike and heavy: the right thing hitting hard enough', () => {
    const hit = (item: 'ball' | 'crate' | 'weight', speed: number) =>
      goalsIn(new Referee().judge([knock(speed, { kind: 'thing', id: 9, item })], room([dummy()]), FRAME, 1));
    expect(hit('ball', 6)).toEqual([]);
    expect(hit('ball', 8)).toEqual(['strike']);
    expect(hit('crate', 8)).toEqual(['strike']);
    expect(hit('weight', 5)).toEqual(['heavy']);
  });

  it('bounce: three trampoline bounces with no floor between', () => {
    const referee = new Referee();
    const bounce: SimEvent = { type: 'bounce', at: { x: 0, y: 0 }, speed: 9, gadget: 'trampoline', thing: 2, target: { kind: 'figure', id: 1 } };
    const up = () => goalsIn(referee.judge([bounce], room([flying()]), FRAME, 1));
    expect([...up(), ...up()]).toEqual([]);
    referee.judge([], room([dummy()]), FRAME, 1);
    expect([...up(), ...up()]).toEqual([]);
    expect(up()).toEqual(['bounce']);
  });

  it('spin: three quarters of a turn, either way, in a single flight', () => {
    const referee = new Referee();
    referee.judge([], room([dummy({ angle: 1 })]), FRAME, 1);
    expect(goalsIn(referee.judge([], room([flying({ angle: 1 - SPIN_RADIANS + 0.2 })]), FRAME, 1))).toEqual([]);
    // A landing starts the count again.
    referee.judge([], room([dummy({ angle: -3 })]), FRAME, 1);
    expect(goalsIn(referee.judge([], room([flying({ angle: -3 + SPIN_RADIANS - 0.2 })]), FRAME, 1))).toEqual([]);
    expect(goalsIn(referee.judge([], room([flying({ angle: -3 + SPIN_RADIANS + 0.1 })]), FRAME, 1))).toEqual(['spin']);
  });

  it('windy: three seconds held up by a fan', () => {
    expect(goalsIn(hold(new Referee(), flying({ inWind: true }), 2900))).not.toContain('windy');
    expect(goalsIn(hold(new Referee(), flying({ inWind: true }), 3100))).toContain('windy');
  });

  it('balloons: floating near the top', () => {
    expect(goalsIn(hold(new Referee(), flying({ balloons: 3, y: 300 }), 200))).toEqual([]);
    expect(goalsIn(hold(new Referee(), flying({ balloons: 3, y: 90 }), 200))).toEqual(['balloons']);
  });

  it('rocket and sky high: reaching the top the right way', () => {
    expect(goalsIn(hold(new Referee(), flying({ rocket: true, y: 100 }), 100))).toEqual(['rocket']);
    const referee = new Referee();
    referee.judge(
      [{ type: 'bounce', at: { x: 0, y: 0 }, speed: 17, gadget: 'spring', thing: 2, target: { kind: 'figure', id: 1 } }],
      room([flying()]),
      FRAME,
      1,
    );
    expect(goalsIn(hold(referee, flying({ y: 80 }), 100))).toEqual(['skyhigh']);
    expect(goalsIn(hold(new Referee(), flying({ y: 80 }), 100))).toEqual([]);
  });

  it('skater: a long slide on ice, not a short one broken by the floor', () => {
    const skate = (referee: Referee, from: number, to: number) => {
      const awards = [];
      for (let x = from; x <= to; x += 10) {
        awards.push(...referee.judge([], room([dummy({ x, touching: new Set<Surface>(['ice']) })]), FRAME, 1));
      }
      return goalsIn(awards);
    };
    const referee = new Referee();
    referee.judge([], room([dummy({ x: 100 })]), FRAME, 1);
    expect(skate(referee, 100, 240)).toEqual([]);
    referee.judge([], room([dummy({ x: 240 })]), FRAME, 1);
    expect(skate(referee, 240, 380)).toEqual([]);
    expect(skate(referee, 380, 480)).toEqual(['skater']);
  });

  describe('human cannonball', () => {
    const fired: SimEvent = { type: 'fired', at: { x: 100, y: 500 }, angle: -0.8, thing: 4, target: { kind: 'figure', id: 1 } };

    it('counts a flight over half the room, even if it glances off the ceiling', () => {
      const referee = new Referee(['liftoff', 'spin']);
      const awards = [...referee.judge([fired], room([flying({ x: 120 })]), FRAME, 1)];
      for (let x = 120; x <= 640; x += 20) {
        const touching = new Set<Surface>(x > 400 && x < 450 ? ['ceiling'] : x < 180 ? ['cannon'] : []);
        awards.push(...referee.judge([], room([dummy({ x, touching })]), FRAME, 1));
      }
      expect(goalsIn(awards)).toEqual(['cannonball']);
    });

    it('does not count one that lands short, however far it rolls afterwards', () => {
      const referee = new Referee();
      referee.judge([fired], room([flying({ x: 120 })]), FRAME, 1);
      hold(referee, flying({ x: 300 }), 300);
      hold(referee, dummy({ x: 320 }), 50);
      expect(goalsIn(hold(referee, dummy({ x: 900 }), 50))).not.toContain('cannonball');
    });

    it('does not count one caught in mid air and carried', () => {
      const referee = new Referee();
      referee.judge([fired], room([flying({ x: 120 })]), FRAME, 1);
      referee.judge([], room([flying({ x: 200, held: true })]), FRAME, 1);
      expect(goalsIn(hold(referee, flying({ x: 800 }), 50))).not.toContain('cannonball');
    });
  });
});
