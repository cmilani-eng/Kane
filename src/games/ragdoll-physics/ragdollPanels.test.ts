/** The words in the boxes, the strings in all three languages, and two traps this site has hit. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, translate, type MessageKey } from '../../i18n';
import { bossPanel, goalPages, goalsPanel, startPanel, unlockPanel } from './ragdollPanels';
import { GOALS, GRAVITIES, ITEM_IDS, PRICES, TOOLS, emptyProgress } from './ragdollRules';
import { aboutKey, goalNameKey, goalWhatKey, gravityKey, hintKey, toolKey, type PricedItem } from './ragdollText';

const nothing = (): void => {};
const priced = ITEM_IDS.filter((item) => PRICES[item] > 0) as PricedItem[];

describe('the way in', () => {
  it('shows what has been done, and its keys only where there is a keyboard', () => {
    const actions = { start: nothing, goals: nothing };
    const desk = startPanel({ ...emptyProgress(), stars: 12 }, true, actions);
    expect(desk.result).toContain('12');
    expect(desk.result).toContain(`6 of ${ITEM_IDS.length}`);
    expect(desk.note).toContain('Space');
    expect(startPanel(emptyProgress(), false, actions).note).not.toContain('Space');
    expect(desk.buttons.find((button) => button.primary)?.onClick).toBe(nothing);
  });
});

describe('the goals box', () => {
  it('shows every goal once across its pages and ticks the finished ones', () => {
    const progress = { ...emptyProgress(), goals: ['strike' as const] };
    for (const perPage of [4, 5]) {
      const pages = Array.from({ length: goalPages(perPage) }, (_, page) =>
        goalsPanel(progress, page, perPage, { next: nothing, back: nothing }).copy ?? '',
      ).join('\n');
      for (const goal of GOALS) {
        expect(pages.split(translate('en-GB', goalNameKey(goal.id))).length).toBeGreaterThanOrEqual(2);
      }
      expect(pages.match(/✓/g)).toHaveLength(1);
    }
  });

  it('says which object a goal still needs, and goes round to the first page', () => {
    const last = goalsPanel(emptyProgress(), goalPages(5) - 1, 5, { next: nothing, back: nothing });
    expect(last.copy).toContain('needs Cannon');
    expect(goalsPanel(emptyProgress(), goalPages(5), 5, { next: nothing, back: nothing }).copy).toBe(
      goalsPanel(emptyProgress(), 0, 5, { next: nothing, back: nothing }).copy,
    );
  });
});

describe('the unlock box', () => {
  it('offers the object only when there are stars enough, and Enter never spends by surprise', () => {
    const short = unlockPanel('fan', { ...emptyProgress(), stars: 90 }, { buy: nothing, back: nothing });
    expect(short.buttons).toHaveLength(1);
    expect(short.note).toContain('60');
    const enough = unlockPanel('fan', { ...emptyProgress(), stars: 150 }, { buy: nothing, back: nothing });
    expect(enough.buttons.map((button) => !!button.primary)).toEqual([true, false]);
    expect(enough.note).toBeUndefined();
  });
});

describe('the boss warning', () => {
  it('asks if you are sure, and Enter does not let it in', () => {
    const spawn = (): void => {};
    const back = (): void => {};
    const box = bossPanel({ spawn, back });
    expect(box.copy).toBe('This is the big boss dummy. Are you sure you want to spawn it?');
    expect(box.buttons.map((button) => button.onClick)).toEqual([spawn, back]);
    expect(box.buttons.find((button) => button.primary)?.onClick).toBe(back);
  });
});

describe('strings', () => {
  const keys: MessageKey[] = [
    ...TOOLS.flatMap((tool) => [toolKey(tool), hintKey(tool)]),
    ...priced.map(aboutKey),
    ...GRAVITIES.map((gravity) => gravityKey(gravity.id)),
    ...GOALS.flatMap((goal) => [goalNameKey(goal.id), goalWhatKey(goal.id)]),
    'hub.ragdoll.blurb',
  ];

  it.each(Object.keys(CATALOGS))('are all there in %s', (locale) => {
    const catalog = CATALOGS[locale as keyof typeof CATALOGS] as Record<string, string>;
    for (const key of keys) expect(catalog[key], key).toBeTruthy();
  });

  // Panel titles and pills have letter spacing, which splits an emoji into "??".
  it('use no emoji', () => {
    for (const catalog of Object.values(CATALOGS)) {
      for (const [key, value] of Object.entries(catalog)) {
        if (!key.startsWith('ragdoll.') && key !== 'hub.ragdoll.blurb') continue;
        expect([...value].every((letter) => letter.codePointAt(0)! < 0x1f000), key).toBe(true);
        if (key.endsWith('.pill') || key.endsWith('.title')) expect(value, key).not.toContain('★');
      }
    }
  });

  // The same site has a game for 10-11 year olds.
  it('keeps the tone gentle: nothing about getting hurt', () => {
    // Whole words only, so that "Ventilador" is not read as the Portuguese for pain.
    const harsh =
      /\b(blood|gore|kill\w*|die[ds]?|dead|death|hurt\w*|pain\w*|injur\w*|weapons?|guns?|bombs?|sangue|matar|morte|morrer|dor|dores|ferid\w*|armas?|sangre|muert\w*|morir|herid\w*|dolor\w*)\b/i;
    for (const catalog of Object.values(CATALOGS)) {
      for (const [key, value] of Object.entries(catalog)) {
        if (key.startsWith('ragdoll.')) expect(value, key).not.toMatch(harsh);
      }
    }
  });
});

describe('the keyboard', () => {
  // Phaser's key captures are shared by the whole game and once stopped children typing in SATs Quest.
  it('is only listened to: no key is ever captured', () => {
    const folder = resolve(import.meta.dirname);
    for (const file of readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.includes('.test'))) {
      expect(readFileSync(resolve(folder, file), 'utf8'), file).not.toMatch(
        /\.(addKey|addKeys|createCursorKeys|addCapture)\s*\(/,
      );
    }
  });

  it('and the game turns on no Phaser physics of its own', () => {
    const scene = readFileSync(resolve(import.meta.dirname, 'RagdollPhysicsScene.ts'), 'utf8');
    expect(scene).not.toMatch(/this\.matter\b|this\.physics\b|physics\s*:/);
  });
});
