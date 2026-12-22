/**
 * Ragdoll Physics — the words in the boxes: the way in, the list of goals, the offer to unlock an
 * object and the warning about the boss. They return plain specs for the shared game panel, so they are tested without
 * a screen.
 *
 * Called by: RagdollPhysicsScene.ts
 * Tested by: ragdollPanels.test.ts
 */
import { t } from '../../i18n';
import type { GamePanelSpec } from '../../presentation/ui/gamePanel';
import { GOALS, ITEM_IDS, PRICES, isUnlocked, neededFor, type Progress } from './ragdollRules';
import { aboutKey, goalNameKey, goalWhatKey, toolKey, type PricedItem } from './ragdollText';

/** `keys` is false on a phone, which has no keyboard to describe. */
export function startPanel(progress: Progress, keys: boolean, actions: { start: () => void; goals: () => void }): GamePanelSpec {
  return {
    pill: t('ragdoll.pill'),
    title: 'Ragdoll Physics',
    copy: t('ragdoll.copy'),
    chain: undefined,
    result: t('ragdoll.wallet', {
      stars: progress.stars,
      objects: ITEM_IDS.filter((item) => isUnlocked(progress, item)).length,
      allObjects: ITEM_IDS.length,
      goals: progress.goals.length,
      allGoals: GOALS.length,
    }),
    note: keys ? `${t('ragdoll.howto')}\n${t('ragdoll.keys')}` : t('ragdoll.howto'),
    buttons: [
      { label: t('ragdoll.start'), primary: true, onClick: actions.start },
      { label: t('ragdoll.hud.goals'), onClick: actions.goals },
    ],
  };
}

export const goalPages = (perPage: number): number => Math.max(1, Math.ceil(GOALS.length / perPage));

export function goalsPanel(
  progress: Progress,
  page: number,
  perPage: number,
  actions: { next: () => void; back: () => void },
): GamePanelSpec {
  const pages = goalPages(perPage);
  const shown = ((page % pages) + pages) % pages;
  const lines = GOALS.slice(shown * perPage, (shown + 1) * perPage).map(({ id, reward }) => {
    const done = progress.goals.includes(id);
    const needs = neededFor(id);
    const locked = needs && !isUnlocked(progress, needs) ? ` (${t('ragdoll.goals.needs', { item: t(toolKey(needs)) })})` : '';
    return `${done ? '✓' : '○'} ${t(goalNameKey(id))}  ★ ${reward}${locked}\n${t(goalWhatKey(id))}`;
  });
  return {
    pill: t('ragdoll.goals.pill'),
    title: t('ragdoll.goals.title'),
    copy: lines.join('\n\n'),
    chain: undefined,
    result: t('ragdoll.goals.count', { done: progress.goals.length, all: GOALS.length, page: shown + 1, pages }),
    note: t('ragdoll.goals.note'),
    buttons: [
      ...(pages > 1 ? [{ label: t('ragdoll.goals.next'), onClick: actions.next }] : []),
      // Enter goes back to the room.
      { label: t('ragdoll.back'), primary: true, onClick: actions.back },
    ],
  };
}

/** The warning before the boss is let in. */
export function bossPanel(actions: { spawn: () => void; back: () => void }): GamePanelSpec {
  return {
    pill: t('ragdoll.boss.pill'),
    title: t('ragdoll.boss.title'),
    copy: t('ragdoll.boss.copy'),
    buttons: [
      { label: t('ragdoll.boss.spawn'), onClick: actions.spawn },
      // Enter takes the careful answer.
      { label: t('ragdoll.boss.cancel'), primary: true, onClick: actions.back },
    ],
  };
}

export function unlockPanel(item: PricedItem, progress: Progress, actions: { buy: () => void; back: () => void }): GamePanelSpec {
  const price = PRICES[item];
  const enough = progress.stars >= price;
  return {
    pill: t('ragdoll.unlock.pill'),
    title: t(toolKey(item)),
    copy: t(aboutKey(item)),
    chain: t('ragdoll.unlock.have', { stars: progress.stars, price }),
    result: undefined,
    note: enough ? undefined : t('ragdoll.unlock.short', { n: price - progress.stars }),
    buttons: [
      ...(enough ? [{ label: t('ragdoll.unlock.buy', { price }), primary: true, onClick: actions.buy }] : []),
      { label: t('ragdoll.back'), primary: !enough, onClick: actions.back },
    ],
  };
}
