import { describe, expect, it } from 'vitest';
import { LEVELS, aiInput, createBrain, type Brain } from './fightAi';
import { ELEMENT_IDS, FIGHTERS, FIGHTER_IDS, FULL_ENERGY, createMatch, gap, stepMatch, type FighterId, type Input, type LevelId, type Match } from './fightRules';

const DT = 1 / 60;

/** A repeatable stand-in for Math.random. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

type Player = (m: Match, i: 0 | 1, rng: () => number) => Input;

const computer = (level: LevelId): Player => {
  const brain: Brain = createBrain();
  return (m, i, rng) => aiInput(m, i, level, brain, DT, rng);
};

/** A young player: walks in, and hits punch and kick about four times a second. */
const masher: Player = (m, i, rng) => {
  const me = m.fighters[i];
  const foe = m.fighters[i === 0 ? 1 : 0];
  const d = Math.max(0.01, gap(me, foe));
  const near = d < 1.75;
  return {
    x: near ? 0 : (foe.x - me.x) / d,
    z: near ? 0 : (foe.z - me.z) / d,
    press: rng() < 4 * DT ? [rng() < 0.55 ? 'punch' : rng() < 0.7 ? 'kick' : 'special'] : [],
  };
};

/** A quick one: seven presses a second, and the special as soon as it is ready and they are near. */
const keen: Player = (m, i, rng) => {
  const me = m.fighters[i];
  const foe = m.fighters[i === 0 ? 1 : 0];
  const d = Math.max(0.01, gap(me, foe));
  const near = d < 1.6;
  return {
    x: near ? 0 : (foe.x - me.x) / d,
    z: near ? 0 : (foe.z - me.z) / d,
    press: rng() < 7 * DT ? [me.energy >= FULL_ENERGY && d < 2 ? 'special' : rng() < 0.5 ? 'punch' : 'kick'] : [],
  };
};

/** Plays a whole match; returns the winner and how many seconds it took. */
function play(a: FighterId, b: FighterId, left: Player, right: Player, seed: number): { won: boolean; seconds: number } {
  const m = createMatch(a, b);
  const rng = seeded(seed);
  let ticks = 0;
  while (m.phase !== 'done' && ticks < 60 * 600) {
    stepMatch(m, [left(m, 0, rng), right(m, 1, rng)], DT);
    ticks++;
  }
  expect(m.phase, `${a} against ${b} never ended`).toBe('done');
  return { won: m.winner === 0, seconds: ticks * DT };
}

/** The share of matches won by `left`, over every pair of elements. */
function winRate(left: () => Player, right: () => Player): number {
  let won = 0;
  let played = 0;
  for (const a of ELEMENT_IDS) {
    for (const b of ELEMENT_IDS) {
      for (let seed = 1; seed <= 4; seed++) {
        if (play(a, b, left(), right(), seed * 97).won) won++;
        played++;
      }
    }
  }
  return won / played;
}

describe('the computer', () => {
  it('gets better in every way from Easy to Hard', () => {
    const { easy, medium, hard } = LEVELS;
    expect(easy.think).toBeGreaterThan(medium.think);
    expect(medium.think).toBeGreaterThan(hard.think);
    for (const key of ['attack', 'parry', 'dodge', 'special', 'carry', 'struggle'] as const) {
      expect(easy[key]).toBeLessThan(medium[key]);
      expect(medium[key]).toBeLessThan(hard[key]);
    }
  });

  it('lets a child who mashes buttons win on Easy, and makes Hard hard', () => {
    const easy = winRate(() => masher, () => computer('easy'));
    const medium = winRate(() => masher, () => computer('medium'));
    const hard = winRate(() => masher, () => computer('hard'));
    expect(easy).toBeGreaterThan(0.7);
    expect(medium).toBeLessThan(easy);
    expect(hard).toBeLessThan(0.35);
  });

  it('gives no element a hopeless or an unbeatable fighter', () => {
    // The Giant's 150 health puts it above the other four on purpose; the next test is about that.
    const even = ELEMENT_IDS.filter((id) => id !== 'giant');
    for (const id of even) {
      let won = 0;
      let played = 0;
      for (const foe of even) {
        if (foe === id) continue;
        for (let seed = 1; seed <= 12; seed++) {
          if (play(id, foe, computer('medium'), computer('medium'), seed * 31).won) won++;
          played++;
        }
      }
      expect(won / played, id).toBeGreaterThan(0.25);
      expect(won / played, id).toBeLessThan(0.75);
    }
  });

  it('makes every rank clearly stronger than the one below it', () => {
    for (const [better, worse] of [['zombie', 'fire'], ['dragon', 'water'], ['kungfu', 'zombie'], ['kungfu', 'dragon'], ['mouse', 'zombie'], ['ghost', 'kungfu'], ['ghost', 'mouse'], ['spartan', 'kungfu'], ['spartan', 'mouse'], ['blackhole', 'ghost'], ['blackhole', 'spartan'], ['mirror', 'ghost'], ['mirror', 'spartan'], ['copycat', 'ghost'], ['copycat', 'spartan']] as const) {
      // Many matches, half from each side: a small sample hides who is ahead.
      let won = 0;
      for (let seed = 1; seed <= 150; seed++) {
        if (play(better, worse, computer('medium'), computer('medium'), seed * 97).won) won++;
        if (!play(worse, better, computer('medium'), computer('medium'), seed * 97).won) won++;
      }
      expect(won / 300, `${better} against ${worse}`).toBeGreaterThan(0.6);
    }
  }, 30_000);

  it.each([['mouse', 'kungfu'], ['copycat', 'blackhole'], ['copycat', 'mirror'], ['blackhole', 'mirror']] as const)('keeps %s and %s, of the same rank, level', (one, other) => {
    let won = 0;
    for (const level of ['medium', 'hard'] as const) {
      for (let seed = 1; seed <= 100; seed++) {
        if (play(one, other, computer(level), computer(level), seed * 97).won) won++;
        if (!play(other, one, computer(level), computer(level), seed * 97).won) won++;
      }
    }
    expect(won / 400).toBeGreaterThan(0.4);
    expect(won / 400).toBeLessThan(0.6);
  }, 30_000);

  it('makes the Mouse no stronger than Kung-Fu in quick hands either', () => {
    const rate = (me: FighterId, foe: FighterId, other: () => Player): number => {
      let won = 0;
      for (let seed = 1; seed <= 150; seed++) {
        if (play(me, foe, keen, other(), seed * 97).won) won++;
        if (!play(foe, me, other(), keen, seed * 97).won) won++;
      }
      return won / 300;
    };
    const even = rate('mouse', 'kungfu', () => keen);
    expect(even).toBeGreaterThan(0.4);
    expect(even).toBeLessThan(0.6);
    expect(rate('mouse', 'dragon', () => keen)).toBeGreaterThan(0.5);
    // Its first trap left Black Hole beaten half the time, where Kung-Fu managed a fifth.
    const medium = (me: FighterId): number => rate(me, 'blackhole', () => computer('medium'));
    expect(medium('mouse')).toBeLessThan(medium('kungfu') + 0.1);
  }, 30_000);

  it('lets a child beat every fighter on Easy, the Giant and the unlocked ones too', () => {
    for (const foe of FIGHTER_IDS) {
      let won = 0;
      // The two top ranks are too much for a free fighter, and turn up unasked only once they are owned: Kung-Fu takes them on.
      const mine = FIGHTERS[foe].rank === 'legendary' || FIGHTERS[foe].rank === 'ultra' ? (['kungfu'] as const) : ELEMENT_IDS;
      for (const me of mine) {
        for (let seed = 1; seed <= 20; seed++) if (play(me, foe, masher, computer('easy'), seed * 97).won) won++;
      }
      expect(won / (20 * mine.length), foe).toBeGreaterThan(0.5);
    }
  });

  it.each(['giant', 'ghost', 'spartan'] as const)('knows %s cannot be picked up, and still gets through a parry held over and over', (id) => {
    const parrier: Player = () => ({ x: 0, z: 0, press: ['parry'] });
    const m = createMatch(id, 'fire');
    const rng = seeded(7);
    const foe = computer('medium');
    const kinds = new Set<string>();
    for (let i = 0; i < 180 * 60 && m.phase !== 'done'; i++) {
      for (const event of stepMatch(m, [parrier(m, 0, rng), foe(m, 1, rng)], DT)) kinds.add(event.kind);
    }
    expect(kinds).not.toContain('uncarried');
    expect(m.phase).toBe('done');
    expect(m.winner).toBe(1);
  });

  it('trades places as the Mirror, and never asks for it as anyone else', () => {
    const swaps = (me: FighterId): number => {
      const m = createMatch(me, 'kungfu');
      const rng = seeded(7);
      const [left, right] = [computer('hard'), computer('hard')];
      let asked = 0;
      while (m.phase !== 'done') {
        const mine = left(m, 0, rng);
        if (mine.press.includes('swap')) asked++;
        stepMatch(m, [mine, right(m, 1, rng)], DT);
      }
      return asked;
    };
    expect(swaps('mirror')).toBeGreaterThan(0);
    expect(swaps('ghost')).toBe(0);
  });

  it('as the Copycat takes the stab from a fighter with much health, and the black hole after', () => {
    for (const [hp, special] of [[FIGHTERS.giant.health, 'spartan'], [60, 'blackhole']] as const) {
      const m = createMatch('copycat', 'giant');
      m.phase = 'fight';
      m.fighters[0].energy = 100;
      m.fighters[1].hp = hp;
      m.fighters[1].x = m.fighters[0].x + 1.6;
      m.fighters[1].z = m.fighters[0].z;
      expect(aiInput(m, 0, 'hard', { ...createBrain(), wait: 0 }, DT, () => 0)).toMatchObject({ press: ['special'], pick: special });
    }
  });

  it('as the Copycat always says which special, and not always the same one', () => {
    const used = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const m = createMatch('copycat', 'kungfu');
      const rng = seeded(seed * 97);
      const [left, right] = [computer('hard'), computer('hard')];
      while (m.phase !== 'done') {
        for (const event of stepMatch(m, [left(m, 0, rng), right(m, 1, rng)], DT)) {
          expect(event.kind).not.toBe('choose');
          if (event.kind === 'special' && event.who === 0) used.add(m.fighters[0].uses);
        }
      }
    }
    expect(used.size).toBeGreaterThan(2);
  });

  it('makes matches that last between half a minute and five', () => {
    for (const id of FIGHTER_IDS) {
      const { seconds } = play(id, 'water', computer('medium'), computer('medium'), 5);
      expect(seconds).toBeGreaterThan(20);
      expect(seconds).toBeLessThan(300);
    }
  });
});
