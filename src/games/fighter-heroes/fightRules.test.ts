import { describe, expect, it } from 'vitest';
import {
  ARENA_R,
  BREAK_FREE,
  CARRY_TIME,
  ELEMENT_IDS,
  FIGHTERS,
  FIGHTER_IDS,
  FULL_ENERGY,
  MOVES,
  SPECIALS,
  SPECIAL_IDS,
  SWAP_WAIT,
  TAIL_WAIT,
  TRAP_DELAY,
  WINS_NEEDED,
  buy,
  createMatch,
  gap,
  owns,
  pickFoe,
  priceOf,
  stepMatch,
  vanished,
  type Action,
  type FightEvent,
  type FighterId,
  type Input,
  type Match,
  type Progress,
  type SpecialId,
} from './fightRules';
import { STORAGE_KEY, loadProgress, saveProgress } from './fightStore';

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
  it('has fourteen, each with a rank', () => {
    expect(FIGHTER_IDS.map((id) => [id, FIGHTERS[id].rank])).toEqual([
      ...ELEMENT_IDS.map((id) => [id, 'common']),
      ['zombie', 'uncommon'],
      ['dragon', 'uncommon'],
      ['kungfu', 'rare'],
      ['mouse', 'rare'],
      ['ghost', 'legendary'],
      ['spartan', 'legendary'],
      ['blackhole', 'ultra'],
      ['mirror', 'ultra'],
      ['copycat', 'ultra'],
    ]);
  });

  it('makes Kung-Fu quicker and stronger than every common and uncommon fighter, with a stronger special', () => {
    const { kungfu } = FIGHTERS;
    for (const id of FIGHTER_IDS) {
      const it = FIGHTERS[id];
      if (it.rank !== 'common' && it.rank !== 'uncommon') continue;
      expect(kungfu.speed).toBeGreaterThan(it.speed);
      expect(kungfu.power).toBeGreaterThan(it.power);
      expect(kungfu.special).toBeGreaterThan(it.special);
    }
  });

  it('gives the Giant 150 health, the most of every rank below legendary, and the Spartan 200, the most of all', () => {
    expect(FIGHTERS.giant.health).toBe(150);
    expect(FIGHTERS.spartan.health).toBe(200);
    for (const id of FIGHTER_IDS) {
      const { rank, health } = FIGHTERS[id];
      if (id !== 'spartan') expect(health).toBeLessThan(200);
      if (id !== 'giant' && rank !== 'legendary' && rank !== 'ultra') expect(health).toBeLessThan(150);
    }
  });

  it('lets only Nebula, Black Hole and the Copycat suck the other one in, right up to it and without hurting', () => {
    expect(FIGHTER_IDS.filter((id) => FIGHTERS[id].pulls)).toEqual(['nebula', 'blackhole', 'copycat']);
    for (const id of FIGHTER_IDS) {
      const m = facing(id, 'fire', 9);
      // Fire runs away the whole time, and it does not help.
      const events = [...run(m, 0.1, press('pull')), ...run(m, 1.7, STILL, { x: 1, z: 0, press: [] }, true)];
      expect(kinds(events)).toEqual(FIGHTERS[id].pulls ? ['pull'] : []);
      expect(m.fighters[1].hp).toBe(FIGHTERS.fire.health);
      const apart = Math.hypot(m.fighters[0].x - m.fighters[1].x, m.fighters[0].z - m.fighters[1].z);
      if (!FIGHTERS[id].pulls) expect(apart).toBeGreaterThan(9);
    }
    const m = facing('blackhole', 'giant', 9);
    run(m, 1.2, press('pull'));
    expect(m.fighters[1].x - m.fighters[0].x).toBeLessThan(1.5);
    // Free to hit them as soon as they are there.
    expect(m.fighters[0].state).toBe('stand');
  });

  it('lets a jump or a hit get out of the pull', () => {
    const m = facing('blackhole', 'kungfu', 6);
    run(m, 0.25, press('pull'), press('jump'));
    const from = m.fighters[1].x;
    run(m, 0.2);
    expect(m.fighters[1].x).toBeCloseTo(from);
    const hit = facing('blackhole', 'fire', 1.4);
    run(hit, 0.15, press('pull'), press('punch'));
    expect(hit.fighters[0].state).toBe('hurt');
  });

  it('lets only Kung-Fu, the Mouse and the Copycat jump', () => {
    for (const id of FIGHTER_IDS) {
      const m = facing(id, 'fire', 4);
      const events = run(m, 0.3, press('jump'));
      const jumps = id === 'kungfu' || id === 'mouse' || id === 'copycat';
      expect(m.fighters[0].y > 0.5).toBe(jumps);
      expect(kinds(events).includes('jump')).toBe(jumps);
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

  it('lets nobody pick up the Ghost or the Spartan, and only the Spartan pick up the Giant', () => {
    for (const foe of FIGHTER_IDS) {
      for (const id of FIGHTER_IDS) {
        const can = foe === 'giant' ? id === 'spartan' : foe !== 'ghost' && foe !== 'spartan';
        const m = facing(id, foe);
        const events = kinds(run(m, 1.5, press('carry'), press('parry')));
        expect(events.filter((kind) => kind === 'grab' || kind === 'uncarried'), `${id} and ${foe}`).toEqual([can ? 'grab' : 'uncarried']);
        if (!can) expect(m.fighters.map((f) => [f.state, f.hp / FIGHTERS[f.id].health])).toEqual([['stand', 1], ['stand', 1]]);
      }
    }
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
    expect(m.fighters[1].energy).toBe(0);
  });

  it.each(SPECIAL_IDS)('%s has one that takes off what the table says and uses up the energy', (id) => {
    const m = facing(id, id === 'fire' ? 'water' : 'fire', 1.6);
    m.fighters[0].energy = FULL_ENERGY;
    // A black hole can be walked out of; standing still takes all of it.
    run(m, 5, press('special'));
    expect(100 - m.fighters[1].hp).toBeCloseTo(FIGHTERS[m.fighters[0].uses].special, 0);
    expect(m.fighters[0].energy).toBeLessThan(FULL_ENERGY);
  });

  it.each(['fire', 'water', 'earth', 'nebula', 'zombie', 'dragon', 'blackhole', 'spartan'] as const)('%s has one that can be stepped away from', (id) => {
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

  it('is over quickly for Black Hole', () => {
    const m = facing('blackhole', 'fire', 2);
    m.fighters[0].energy = FULL_ENERGY;
    const events = run(m, 1.25, press('special'));
    expect(kinds(events)).toContain('hit');
    expect(m.fighters[0].state).toBe('stand');
    expect(m.blasts).toEqual([]);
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

  it('gives the zombie half of what its cloud takes, and no more health than it began with', () => {
    for (const [before, after] of [[50, 65], [120, FIGHTERS.zombie.health]]) {
      const m = facing('zombie', 'fire', 1.6);
      m.fighters[0].energy = FULL_ENERGY;
      m.fighters[0].hp = before;
      run(m, 5, press('special'));
      expect(m.fighters[0].hp).toBeCloseTo(after);
    }
  });

  it('lets even the slow Giant walk away from the scare of the ghost', () => {
    const m = facing('ghost', 'giant', 4);
    m.fighters[0].energy = FULL_ENERGY;
    run(m, SPECIALS.ghost.cast + 0.05, press('special'));
    expect(m.fighters[0].x).toBeGreaterThan(m.fighters[1].x);
    run(m, 1, STILL, { x: -1, z: 0, press: [] }, true);
    expect(m.fighters[1].hp).toBe(FIGHTERS.giant.health);
  });

  it('lets nothing touch a ghost that has vanished, and brings it back behind them', () => {
    const m = facing('ghost', 'fire', 1.6);
    m.fighters[0].energy = FULL_ENERGY;
    run(m, 0.45, press('special'), press('punch'));
    expect(m.fighters[0].hp).toBe(FIGHTERS.ghost.health);
    expect(m.fighters[0].x).toBeLessThan(m.fighters[1].x);
    run(m, 0.1);
    expect(m.fighters[0].x).toBeGreaterThan(m.fighters[1].x);
  });

  it('brings the ghost back in front, looking at them, when their back is to the edge', () => {
    const m = facing('ghost', 'fire', 1.6);
    const [ghost, foe] = m.fighters;
    ghost.energy = FULL_ENERGY;
    ghost.x = ARENA_R - 1.6;
    foe.x = ARENA_R;
    run(m, SPECIALS.ghost.cast + 0.1, press('special'));
    expect(ghost.x).toBeLessThan(foe.x);
    expect(Math.hypot(ghost.x, ghost.z)).toBeLessThanOrEqual(ARENA_R);
    expect(Math.sin(ghost.face)).toBeCloseTo(1);
  });

  it('does not make up for the beats of a breath or a cloud that they were out of', () => {
    for (const kind of ['dragon', 'zombie', 'nebula'] as const) {
      const m = facing(kind, 'giant', 6);
      const foe = m.fighters[1];
      const blast = { kind, owner: 0 as const, x: -3, z: 0, dx: 1, dz: 0, t: 0, hits: 0 };
      m.blasts.push(blast);
      foe.safe = SPECIALS[kind].lasts * 0.75;
      foe.x = -1.8;
      run(m, SPECIALS[kind].lasts + 0.1);
      expect(blast.hits, kind).toBeGreaterThan(0);
      expect(blast.hits, kind).toBeLessThanOrEqual(2);
    }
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

describe('the Mouse', () => {
  /** The Mouse has just thrown its trap at someone `apart` metres away. */
  const thrown = (foe: FighterId, apart = 1.4): Match => {
    const m = facing('mouse', foe, apart);
    m.fighters[0].energy = FULL_ENERGY;
    run(m, SPECIALS.mouse.cast + DT, press('special'));
    expect(m.blasts).toMatchObject([{ kind: 'mouse', x: m.fighters[1].x }]);
    return m;
  };

  it('has 80 health, the least of all', () => {
    expect(FIGHTERS.mouse.health).toBe(80);
    expect(Math.min(...FIGHTER_IDS.map((id) => FIGHTERS[id].health))).toBe(80);
  });

  it('holds them for five seconds, in which they can do nothing', () => {
    const m = thrown('kungfu');
    run(m, TRAP_DELAY + DT);
    const foe = m.fighters[1];
    expect(foe.state).toBe('trapped');
    const x = foe.x;
    const events = run(m, 4.4, STILL, { x: 1, z: 0, press: ['punch', 'jump', 'special', 'parry'] }, true);
    events.push(...run(m, 0.5));
    expect(events).toEqual([]);
    expect([foe.state, foe.x, foe.y]).toEqual(['trapped', x, 0]);
    run(m, 0.15);
    expect(foe.state).toBe('stand');
    expect(m.blasts).toEqual([]);
  });

  it('hurts them while they are held, without setting them free, filling the bar or picking them up', () => {
    const m = thrown('kungfu');
    const [mouse, foe] = m.fighters;
    run(m, TRAP_DELAY + DT);
    mouse.energy = 0;
    for (let i = 0; i < 4; i++) run(m, 0.6, press('kick'));
    expect(foe.hp).toBeCloseTo(FIGHTERS.kungfu.health - 4 * MOVES.kick.damage * 0.5);
    run(m, 0.6, press('carry'));
    expect(foe.state).toBe('trapped');
    expect(mouse.energy).toBe(0);
  });

  it('lets them go unharmed: a blow that waits for the end of it misses', () => {
    const m = thrown('kungfu');
    run(m, TRAP_DELAY + 4.9);
    const foe = m.fighters[1];
    expect([foe.state, foe.hp]).toEqual(['trapped', FIGHTERS.kungfu.health]);
    run(m, 0.5, press('kick'));
    expect([foe.state, foe.hp]).toEqual(['stand', FIGHTERS.kungfu.health]);
  });

  it('can be walked away from, and lies there for whoever comes back', () => {
    const m = thrown('giant');
    const foe = m.fighters[1];
    run(m, TRAP_DELAY, STILL, { x: 1, z: 0, press: [] }, true);
    run(m, 1);
    expect(foe.state).toBe('stand');
    run(m, 1, STILL, { x: -1, z: 0, press: [] }, true);
    expect(foe.state).toBe('trapped');
  });

  it('misses them while they are in the air', () => {
    const m = thrown('kungfu');
    run(m, TRAP_DELAY - 0.1);
    run(m, 0.3, STILL, press('jump'));
    expect(m.fighters[1].y).toBeGreaterThan(0.5);
    expect(m.fighters[1].state).toBe('stand');
  });

  it('makes them drop whoever they carry', () => {
    const m = facing('fire', 'water');
    run(m, 0.5, press('carry'));
    expect(m.fighters.map((f) => f.state)).toEqual(['carry', 'held']);
    const { x, z } = m.fighters[0];
    m.blasts.push({ kind: 'mouse', owner: 1, x, z, dx: 1, dz: 0, t: TRAP_DELAY, hits: 0 });
    run(m, 0.05);
    expect(m.fighters[0].state).toBe('trapped');
    expect(m.fighters[1].state).not.toBe('held');
  });
});

describe('the Spartan', () => {
  it('is the slowest of all, and hits harder with his spear than with his feet', () => {
    for (const id of FIGHTER_IDS) if (id !== 'spartan') expect(FIGHTERS[id].speed).toBeGreaterThan(FIGHTERS.spartan.speed);
    const took = (move: 'punch' | 'kick'): number => {
      const m = facing('spartan', 'fire');
      stepMatch(m, [press(move), STILL], DT);
      run(m, 1.5);
      return 100 - m.fighters[1].hp;
    };
    expect(took('kick')).toBeGreaterThan(0);
    expect(took('punch')).toBeGreaterThan(took('kick'));
  });

  it.each([[7, 4], [8, 4], [100, 50], [1, 1], [6.3, 4]])('halves their health, rounding up: %s leaves %s', (hp, left) => {
    const m = facing('spartan', 'fire', 1.6);
    m.fighters[0].energy = FULL_ENERGY;
    m.fighters[1].hp = hp;
    run(m, 2, press('special'));
    expect(m.fighters[1].hp).toBeCloseTo(left);
  });
});

describe('the Mirror', () => {
  /** A Mirror on the left, facing someone in the middle of something. */
  const against = (foe: FighterId, state: 'stand' | 'punch' | 'kick' = 'stand', t = 0): Match => {
    const m = facing('mirror', foe, 1.5);
    Object.assign(m.fighters[1], { state, t, len: state === 'stand' ? 0 : MOVES[state].len / FIGHTERS[foe].speed });
    return m;
  };

  it('takes nine tenths of every hit, and gives the last tenth back', () => {
    const m = facing('mirror', 'water');
    run(m, 0.5, STILL, press('punch'));
    const hurt = FIGHTERS.mirror.health - m.fighters[0].hp;
    const back = FIGHTERS.water.health - m.fighters[1].hp;
    expect(hurt).toBeCloseTo(MOVES.punch.damage * 0.9);
    expect(back).toBeCloseTo(MOVES.punch.damage * 0.1);
  });

  it('has the special of whoever it fights', () => {
    for (const foe of SPECIAL_IDS) expect(createMatch('mirror', foe).fighters[0].uses).toBe(foe);
    const m = against('ghost');
    m.fighters[0].energy = FULL_ENERGY;
    run(m, 0.3, press('special'));
    expect(vanished(m.fighters[0])).toBe(true);
  });

  it('against another Mirror turns a hit back, doubled', () => {
    const m = against('mirror');
    m.fighters[0].energy = FULL_ENERGY;
    run(m, 0.2, press('special'));
    expect(kinds(run(m, 0.3, STILL, press('punch'), true))).toContain('parry');
    expect(m.fighters[0].hp).toBe(FIGHTERS.mirror.health);
    expect(FIGHTERS.mirror.health - m.fighters[1].hp).toBeCloseTo(MOVES.punch.damage * FIGHTERS.mirror.power * 2);
  });

  it('trades places with R, and then has to wait 20 seconds', () => {
    const m = against('fire');
    const [mirror, foe] = m.fighters;
    const [left, right] = [mirror.x, foe.x];
    expect(kinds(stepMatch(m, [press('swap'), STILL], DT))).toContain('swap');
    expect([mirror.x, foe.x]).toEqual([right, left]);
    run(m, SWAP_WAIT - 0.1, press('swap'), STILL, true);
    expect(mirror.x).toBeGreaterThan(foe.x);
    run(m, 0.2, press('swap'), STILL, true);
    expect(mirror.x).toBeLessThan(foe.x);
  });

  it.each(['dragon', 'giant', 'ghost', 'spartan'] as const)('carries %s, who was carrying it, even if nobody could pick them up', (foe) => {
    const m = against(foe);
    run(m, 0.6, STILL, press('carry'));
    expect(m.fighters.map((f) => f.state)).toEqual(['held', 'carry']);
    stepMatch(m, [press('swap'), STILL], DT);
    expect(m.fighters.map((f) => f.state)).toEqual(['carry', 'held']);
    run(m, 3);
    expect(m.fighters[1].hp).toBeLessThan(FIGHTERS[foe].health);
    expect(m.fighters[0].hp).toBe(FIGHTERS.mirror.health);
  });

  it.each(FIGHTER_IDS.filter((id) => id !== 'mirror'))('lands the punch %s was about to land', (foe) => {
    // Just before it lands: later for a slow fighter than for a quick one.
    const m = against(foe, 'punch', (MOVES.punch.from - 0.02) / FIGHTERS[foe].speed);
    stepMatch(m, [press('swap'), STILL], DT);
    run(m, 0.3);
    expect(m.fighters[0].hp).toBe(FIGHTERS.mirror.health);
    expect(FIGHTERS[foe].health - m.fighters[1].hp).toBeCloseTo(MOVES.punch.damage * FIGHTERS.mirror.power);
  });

  it('sends back a fireball on its way', () => {
    const m = facing('mirror', 'fire', 5);
    m.fighters[1].energy = FULL_ENERGY;
    run(m, 0.5, STILL, press('special'));
    expect(m.blasts).toHaveLength(1);
    stepMatch(m, [press('swap'), STILL], DT);
    run(m, 4);
    expect(m.fighters[0].hp).toBe(FIGHTERS.mirror.health);
    expect(m.fighters[1].hp).toBeLessThan(100);
  });

  it('keeps the wait from round to round', () => {
    const m = against('fire');
    stepMatch(m, [press('swap'), STILL], DT);
    m.fighters[1].hp = 0;
    run(m, 4);
    expect(m.round).toBe(2);
    expect(m.fighters[0].swapWait).toBeGreaterThan(10);
  });
});

describe('the tail whack', () => {
  const power = FIGHTERS.dragon.power;
  const landed = (action: Action, foe: Input = STILL): { m: Match; at: number } => {
    const m = facing('dragon', 'fire');
    let at = 0;
    for (let i = 0; i < 60; i++) {
      stepMatch(m, i === 0 ? [press(action), foe] : [STILL, STILL], DT);
      if (at === 0 && m.fighters[1].hp < 100) at = i * DT;
    }
    return { m, at };
  };

  it('takes off as much as a kick, sooner, and stuns for longer', () => {
    const tail = landed('tail');
    const kick = landed('kick');
    expect(100 - tail.m.fighters[1].hp).toBeCloseTo(MOVES.kick.damage * power);
    expect(tail.m.fighters[1].hp).toBeCloseTo(kick.m.fighters[1].hp);
    expect(tail.at).toBeGreaterThan(0);
    expect(tail.at).toBeLessThan(kick.at * 0.6);
  });

  it('goes through a parry, and each of them takes half', () => {
    const { m } = landed('tail', press('parry'));
    const half = (MOVES.kick.damage * power) / 2;
    expect(100 - m.fighters[1].hp).toBeCloseTo(half);
    expect(FIGHTERS.dragon.health - m.fighters[0].hp).toBeCloseTo(half);
    expect(m.fighters[1].energy).toBe(0);
  });

  it('has to wait five seconds, and only those with a tail have it', () => {
    const m = facing('dragon', 'fire', 6);
    const used = (seconds: number): number => kinds(run(m, seconds, press('tail'), STILL, true)).filter((kind) => kind === 'swing').length;
    expect(used(TAIL_WAIT - 0.1)).toBe(1);
    expect(used(0.3)).toBe(1);
    expect(FIGHTER_IDS.filter((id) => FIGHTERS[id].tails)).toEqual(['dragon', 'copycat']);
    const n = facing('giant', 'fire');
    expect(kinds(run(n, 0.5, press('tail')))).not.toContain('swing');
  });
});

describe('the Copycat', () => {
  const choose = (pick: SpecialId): Input => ({ x: 0, z: 0, press: ['special'], pick });
  const ready = (foe: FighterId = 'fire', apart = 1.6): Match => {
    const m = facing('copycat', foe, apart);
    m.fighters[0].energy = FULL_ENERGY;
    return m;
  };

  it('has every extra move there is', () => {
    const { jumps, pulls, swaps, tails } = FIGHTERS.copycat;
    expect([jumps, pulls, swaps, tails]).toEqual([true, true, true, true]);
  });

  it('is asked which special, and keeps its energy until it says', () => {
    const m = ready();
    expect(kinds(stepMatch(m, [press('special'), STILL], DT))).toContain('choose');
    expect(m.fighters[0]).toMatchObject({ state: 'stand', energy: FULL_ENERGY });
    expect(kinds(stepMatch(m, [choose('ghost'), STILL], DT))).toContain('special');
    expect(m.fighters[0]).toMatchObject({ state: 'special', uses: 'ghost', energy: 0 });
  });

  it.each(SPECIAL_IDS.filter((id) => id !== 'mirror'))('can use the special of %s', (id) => {
    const m = ready(id === 'fire' ? 'water' : 'fire');
    run(m, 5, choose(id));
    expect(100 - m.fighters[1].hp).toBeCloseTo(FIGHTERS[id].special, 0);
  });

  it('can turn a hit back with the special of the Mirror', () => {
    const m = ready();
    run(m, 0.2, choose('mirror'));
    run(m, 0.3, STILL, press('kick'));
    expect(m.fighters[0].hp).toBe(FIGHTERS.copycat.health);
    expect(100 - m.fighters[1].hp).toBeCloseTo(MOVES.kick.damage * FIGHTERS.fire.power * 2);
  });

  it('gives the Mirror the same choice', () => {
    const m = facing('mirror', 'copycat', 1.6);
    m.fighters[0].energy = FULL_ENERGY;
    expect(kinds(stepMatch(m, [press('special'), STILL], DT))).toContain('choose');
    stepMatch(m, [choose('dragon'), STILL], DT);
    expect(m.fighters[0]).toMatchObject({ state: 'special', uses: 'dragon' });
  });

  it('trades a special that has begun along with its place', () => {
    const m = ready('copycat');
    stepMatch(m, [choose('ghost'), STILL], DT);
    stepMatch(m, [STILL, press('swap')], DT);
    expect(m.fighters.map((f) => f.state)).toEqual(['stand', 'special']);
    expect(m.fighters[1].uses).toBe('ghost');
    run(m, 2);
    expect(FIGHTERS.copycat.health - m.fighters[0].hp).toBeCloseTo(FIGHTERS.ghost.special);
    // Anyone else goes back to their own.
    const n = facing('copycat', 'fire', 1.6);
    n.fighters[1].energy = FULL_ENERGY;
    stepMatch(n, [STILL, press('special')], DT);
    stepMatch(n, [press('swap'), STILL], DT);
    expect(n.fighters[0]).toMatchObject({ state: 'special', uses: 'fire' });
    run(n, 3);
    n.fighters[1].energy = FULL_ENERGY;
    stepMatch(n, [STILL, press('special')], DT);
    expect(n.fighters[1]).toMatchObject({ state: 'special', uses: 'fire' });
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
  const has = (points: number, ...bought: FighterId[]): Progress => ({ points, bought });

  it('sells nine, dearer with every rank, and gives the elements away', () => {
    for (const id of ELEMENT_IDS) expect(owns(has(0), id)).toBe(true);
    for (const [id, price] of [['zombie', 8000], ['dragon', 9000], ['kungfu', 10000], ['mouse', 10000], ['ghost', 12000], ['spartan', 12000], ['blackhole', 15000], ['mirror', 15000], ['copycat', 15000]] as const) {
      expect(priceOf(id)).toBe(price);
      expect(buy(has(price - 1), id)).toEqual(has(price - 1));
      expect(buy(has(price + 50), id)).toEqual(has(50, id));
    }
  });

  it('unlocks nobody until they are bought, however many points there are', () => {
    for (const id of FIGHTER_IDS.slice(5)) expect(owns(has(1e6), id)).toBe(false);
  });

  it('never charges twice, or for a fighter who is free', () => {
    const once = buy(has(20000), 'zombie');
    expect(buy(once, 'zombie')).toEqual(once);
    expect(buy(once, 'fire')).toEqual(once);
    expect(buy(once, 'kungfu')).toEqual(has(2000, 'zombie', 'kungfu'));
  });

  it('never picks the player, or anyone still locked, as the one to fight', () => {
    for (let r = 0; r < 1; r += 0.05) {
      expect(['fire', ...FIGHTER_IDS.slice(5)]).not.toContain(pickFoe('fire', has(1e6), () => r));
      expect(['fire', 'zombie', 'dragon']).not.toContain(pickFoe('fire', has(0, 'kungfu'), () => r));
    }
    expect(pickFoe('fire', has(0, 'kungfu'), () => 0.99)).toBe('kungfu');
  });

  it('leaves Kung-Fu with those who had him before there was a shop, and with nobody else', () => {
    const load = (note: string): Progress => loadProgress({ getItem: () => note, setItem: () => undefined });
    expect(load('{"points":999}')).toEqual(has(999));
    expect(load('{"points":1000}')).toEqual(has(1000, 'kungfu'));
    // Notes written since say who was bought, so points alone no longer bring him.
    expect(load('{"points":9000,"bought":[]}')).toEqual(has(9000));
    expect(load('{"points":9000,"bought":["zombie"]}')).toEqual(has(9000, 'zombie'));
  });

  it('remembers them, and survives a broken note', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(loadProgress(storage)).toEqual(has(0));
    saveProgress(has(350, 'dragon'), storage);
    expect(loadProgress(storage)).toEqual(has(350, 'dragon'));
    kept.set(STORAGE_KEY, '{"points":5,"bought":["kungfu","fire","nobody",7,"kungfu"]}');
    expect(loadProgress(storage)).toEqual(has(5, 'kungfu'));
    for (const bad of ['{', 'null', '7', '{"points":"9"}', '{"points":-5}', '{"points":1e999}', '{"bought":"kungfu"}']) {
      kept.set(STORAGE_KEY, bad);
      expect(loadProgress(storage)).toEqual(has(0));
    }
  });
});
