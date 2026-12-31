import { describe, expect, it } from 'vitest';
import {
  BREAK_FREE,
  CARRY_TIME,
  ELEMENT_IDS,
  FIGHTERS,
  FIGHTER_IDS,
  FULL_ENERGY,
  UNLOCK_POINTS,
  WINS_NEEDED,
  createMatch,
  gap,
  isUnlocked,
  pickFoe,
  stepMatch,
  type Action,
  type FightEvent,
  type FighterId,
  type Input,
  type Match,
} from './fightRules';
import { STORAGE_KEY, loadPoints, savePoints } from './fightStore';

const DT = 1 / 60;
const STILL: Input = { x: 0, z: 0, press: [] };
const press = (...actions: Action[]): Input => ({ x: 0, z: 0, press: actions });

/** Runs `seconds` of the match; the inputs given are for the first tick only, or for all if `hold`. */
function run(m: Match, seconds: number, a: Input = STILL, b: Input = STILL, hold = false): FightEvent[] {
  const events: FightEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...stepMatch(m, i === 0 || hold ? [a, b] : [STILL, STILL], DT));
  }
  return events;
}

/** A match that has begun, with the two standing `apart` metres from each other. */
function facing(left: FighterId, right: FighterId, apart = 1.4): Match {
  const m = createMatch(left, right);
  run(m, 2);
  expect(m.phase).toBe('fight');
  m.fighters[0].x = -apart / 2;
  m.fighters[1].x = apart / 2;
  return m;
}

const kinds = (events: FightEvent[]): string[] => events.map((e) => e.kind);

describe('the fighters', () => {
  it('has the five elements and Kung-Fu', () => {
    expect(FIGHTER_IDS).toEqual(['fire', 'water', 'giant', 'earth', 'nebula', 'kungfu']);
  });

  it('makes Kung-Fu quicker and stronger than every element, with a stronger special and a tiny bit more health', () => {
    const kungfu = FIGHTERS.kungfu;
    for (const id of ELEMENT_IDS) {
      const it = FIGHTERS[id];
      expect(kungfu.speed).toBeGreaterThan(it.speed);
      expect(kungfu.power).toBeGreaterThan(it.power);
      expect(kungfu.special).toBeGreaterThan(it.special);
      expect(kungfu.health - it.health).toBeGreaterThan(0);
      expect(kungfu.health - it.health).toBeLessThanOrEqual(15);
    }
  });

  it('lets only Kung-Fu jump', () => {
    for (const id of FIGHTER_IDS) {
      const m = facing(id, 'fire', 4);
      const events = run(m, 0.3, press('jump'));
      expect(m.fighters[0].y > 0.5).toBe(id === 'kungfu');
      expect(kinds(events).includes('jump')).toBe(id === 'kungfu');
      run(m, 1);
      expect(m.fighters[0].y).toBe(0);
    }
  });
});

describe('moves', () => {
  it('hurts more with a kick than with a punch, and only within reach', () => {
    const lost = (move: Action, apart: number): number => {
      const m = facing('water', 'fire', apart);
      run(m, 1, press(move));
      return 100 - m.fighters[1].hp;
    };
    expect(lost('punch', 1.4)).toBe(6);
    expect(lost('kick', 1.4)).toBe(10);
    expect(lost('punch', 4)).toBe(0);
    expect(lost('kick', 4)).toBe(0);
  });

  it('stops a punch with a parry and leaves the puncher open', () => {
    const m = facing('fire', 'water');
    const events = run(m, 0.3, press('punch'), press('parry'));
    expect(kinds(events)).toContain('parry');
    expect(m.fighters[1].hp).toBe(100);
    expect(m.fighters[0].state).toBe('hurt');
  });

  it('does not stop a punch with a parry that came too early', () => {
    const m = facing('fire', 'water');
    run(m, 0.36, STILL, press('parry'));
    run(m, 0.12, press('punch'));
    expect(m.fighters[1].hp).toBeLessThan(100);
  });

  it('picks up someone who is parrying, walks with them and throws them', () => {
    const m = facing('water', 'fire');
    run(m, 0.3, press('carry'), press('parry'));
    expect(m.fighters.map((f) => f.state)).toEqual(['carry', 'held']);
    run(m, 0.5, { x: -1, z: 0, press: [] }, STILL, true);
    const [a, b] = m.fighters;
    expect(a.x).toBeLessThan(-1);
    expect([b.x, b.z]).toEqual([a.x, a.z]);
    expect(b.hp).toBe(100);
    run(m, 1, press('carry'));
    expect(b.hp).toBe(86);
    expect(gap(a, b)).toBeGreaterThan(2);
  });

  it('lets nobody pick up the Giant, not even another Giant', () => {
    for (const id of FIGHTER_IDS) {
      const m = facing(id, 'giant');
      const events = run(m, 1, press('carry'), press('parry'));
      expect(kinds(events).filter((kind) => kind === 'heavy')).toHaveLength(1);
      expect(kinds(events)).not.toContain('grab');
      expect(m.fighters.map((f) => [f.state, f.hp / FIGHTERS[f.id].health])).toEqual([['stand', 1], ['stand', 1]]);
    }
    const m = facing('giant', 'fire');
    expect(kinds(run(m, 0.3, press('carry')))).toContain('grab');
  });

  it('throws by itself when the carry has lasted long enough', () => {
    const m = facing('water', 'fire');
    run(m, 0.3, press('carry'));
    run(m, CARRY_TIME + 1);
    expect(m.fighters[1].hp).toBe(86);
  });

  it('lets a carried fighter break free by pressing buttons', () => {
    const m = facing('water', 'fire');
    run(m, 0.3, press('carry'));
    const events: FightEvent[] = [];
    for (let i = 0; i < BREAK_FREE; i++) events.push(...run(m, 0.1, STILL, press('punch')));
    expect(kinds(events)).toContain('free');
    expect(m.fighters[1].hp).toBe(100);
    expect(m.fighters[0].state).not.toBe('carry');
  });

  it('knocks down instead of letting anyone be hit for ever', () => {
    for (const id of FIGHTER_IDS) {
      const m = facing(id, 'giant');
      let floored = false;
      for (let i = 0; i < 180 && !floored; i++) {
        stepMatch(m, [{ x: 1, z: 0, press: ['punch'] }, STILL], DT);
        floored = m.fighters[1].state === 'down';
      }
      expect(floored).toBe(true);
      const hp = m.fighters[1].hp;
      run(m, 0.8, { x: 1, z: 0, press: ['punch'] }, STILL, true);
      expect(m.fighters[1].hp).toBe(hp);
    }
  });

  it('keeps both fighters inside the arena', () => {
    const m = facing('water', 'fire');
    run(m, 5, { x: -1, z: 0.4, press: [] }, { x: 1, z: 1, press: [] }, true);
    for (const f of m.fighters) expect(Math.hypot(f.x, f.z)).toBeLessThanOrEqual(7.001);
  });
});

describe('specials', () => {
  it('needs full energy, which hits build up', () => {
    const m = facing('fire', 'water', 3);
    run(m, 1, press('special'));
    expect(m.fighters[1].hp).toBe(100);
    m.fighters[0].x = -0.7;
    m.fighters[1].x = 0.7;
    run(m, 1, press('punch'));
    expect(m.fighters[0].energy).toBeGreaterThan(0);
    expect(m.fighters[1].energy).toBeGreaterThan(0);
  });

  it.each(FIGHTER_IDS)('%s has one that takes off what the table says and uses up the energy', (id) => {
    const m = facing(id, id === 'fire' ? 'water' : 'fire', 1.6);
    m.fighters[0].energy = FULL_ENERGY;
    // A black hole can be walked out of; standing still takes all of it.
    run(m, 5, press('special'));
    expect(100 - m.fighters[1].hp).toBeCloseTo(FIGHTERS[id].special, 0);
    expect(m.fighters[0].energy).toBeLessThan(FULL_ENERGY);
  });

  it.each(['fire', 'water', 'earth', 'nebula'] as const)('%s has one that can be stepped away from', (id) => {
    const m = facing(id, 'kungfu', 4.5);
    m.fighters[0].energy = FULL_ENERGY;
    run(m, 3, press('special'), STILL);
    const hit = 110 - m.fighters[1].hp;
    const n = facing(id, 'kungfu', 4.5);
    n.fighters[0].energy = FULL_ENERGY;
    stepMatch(n, [press('special'), STILL], DT);
    run(n, 3, STILL, { x: 0.3, z: 1, press: [] }, true);
    expect(110 - n.fighters[1].hp).toBeLessThan(hit);
  });

  it('lets a jump clear the stomp of the giant', () => {
    const m = facing('giant', 'kungfu', 3);
    m.fighters[0].energy = FULL_ENERGY;
    run(m, 0.45, press('special'));
    run(m, 1, STILL, press('jump'));
    expect(m.fighters[1].hp).toBe(110);
  });

  it('gives water some health back', () => {
    const m = facing('water', 'fire', 2);
    m.fighters[0].energy = FULL_ENERGY;
    m.fighters[0].hp = 50;
    run(m, 2, press('special'));
    expect(m.fighters[0].hp).toBe(60);
  });

  it('cannot leave two fighters stuck when the carrier is hit', () => {
    const m = facing('water', 'fire');
    run(m, 0.3, press('carry'));
    m.blasts.push({ kind: 'fire', owner: 1, x: m.fighters[0].x, z: 0, dx: 1, dz: 0, t: 0, hits: 0 });
    run(m, 0.1);
    expect(m.fighters[1].state).toBe('stand');
    expect(m.fighters[0].state).toBe('hurt');
  });
});

describe('rounds', () => {
  it('ends after two rounds won, and keeps energy between them', () => {
    const m = facing('fire', 'water');
    m.fighters[0].energy = 40;
    m.fighters[1].hp = 1;
    expect(kinds(run(m, 0.4, press('punch')))).toContain('ko');
    expect(m.wins).toEqual([1, 0]);
    run(m, 3);
    expect(m.round).toBe(2);
    expect(m.fighters[1].hp).toBe(100);
    expect(m.fighters[0].energy).toBeGreaterThan(40);
    run(m, 2);
    m.fighters[0].x = -0.7;
    m.fighters[1].x = 0.7;
    m.fighters[1].hp = 1;
    run(m, 4, press('punch'));
    expect(m.phase).toBe('done');
    expect(m.wins).toEqual([WINS_NEEDED, 0]);
    expect(m.winner).toBe(0);
  });

  it('plays the round again when both fall at once', () => {
    const m = facing('fire', 'water');
    m.fighters[0].hp = m.fighters[1].hp = 0;
    run(m, 0.1);
    expect(m.winner).toBeNull();
    expect(m.wins).toEqual([0, 0]);
    run(m, 5);
    expect(m.phase).toBe('fight');
  });
});

describe('points', () => {
  it('unlocks Kung-Fu, and only Kung-Fu, with points', () => {
    for (const id of ELEMENT_IDS) expect(isUnlocked(id, 0)).toBe(true);
    expect(isUnlocked('kungfu', UNLOCK_POINTS - 1)).toBe(false);
    expect(isUnlocked('kungfu', UNLOCK_POINTS)).toBe(true);
  });

  it('never picks the player, or a Kung-Fu still locked, as the one to fight', () => {
    for (let r = 0; r < 1; r += 0.05) {
      expect(['fire', 'kungfu']).not.toContain(pickFoe('fire', 0, () => r));
      expect(pickFoe('fire', UNLOCK_POINTS, () => r)).not.toBe('fire');
    }
    expect(pickFoe('fire', UNLOCK_POINTS, () => 0.99)).toBe('kungfu');
  });

  it('remembers them, and survives a broken note', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(loadPoints(storage)).toBe(0);
    savePoints(350, storage);
    expect(loadPoints(storage)).toBe(350);
    for (const bad of ['{', 'null', '7', '{"points":"9"}', '{"points":-5}', '{"points":1e999}']) {
      kept.set(STORAGE_KEY, bad);
      expect(loadPoints(storage)).toBe(0);
    }
  });
});
