/**
 * What a banned player sees over the whole site, and the message when the owner lets them back in.
 * The notice only stops an honest browser; database.rules.json is what refuses a banned account.
 *
 * Called by: src/social/accountWatch.ts
 */
import { t } from '../../i18n';
import { buildPickerCard, type PickerCardOptions } from './pickerCard';
import { keepFromPhaser } from './hubSheet';

const ROOT_ID = 'kane-ban-notice';

/** Nothing under the notice may hear a key. Its own button still gets Enter, Space and Tab. */
function swallowKeys(event: KeyboardEvent): void {
  event.stopImmediatePropagation();
  const button = document.querySelector<HTMLElement>(`#${ROOT_ID} button`);
  if (event.key === 'Tab' || !button) event.preventDefault();
  button?.focus();
}

export function hideBanNotice(): void {
  document.getElementById(ROOT_ID)?.remove();
  window.removeEventListener('keydown', swallowKeys, true);
}

function show(card: PickerCardOptions): void {
  hideBanNotice();
  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.className = 'fixed inset-0 z-[10002] flex items-center justify-center overflow-y-auto bg-kane-night p-4 font-sans';
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', card.title);
  root.tabIndex = -1;
  root.append(buildPickerCard(card));
  keepFromPhaser(root);
  document.body.append(root);
  window.addEventListener('keydown', swallowKeys, true);
  (root.querySelector('button') ?? root).focus();
}

export function showBanNotice(): void {
  show({ tag: 'Kane.games', title: t('ban.title'), body: t('ban.body') });
}

export function showUnbanNotice(onRead: () => void): void {
  show({
    tag: 'Kane.games',
    title: t('ban.backTitle'),
    body: t('ban.backBody'),
    action: {
      label: t('ban.backOk'),
      onClick: () => {
        hideBanNotice();
        onRead();
      },
    },
  });
}
