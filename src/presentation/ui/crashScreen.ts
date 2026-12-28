/**
 * What the player sees when a game stops on an error: what happened, and the way back to the
 * picker. The way back is a page load, because a game that stopped half way cannot be trusted
 * to clean up after itself. DOM, not Phaser: Phaser is what has just stopped.
 *
 * Called by: src/main.ts. Tested by: scripts/smokePicker.mjs (in a browser).
 */
import { t } from '../../i18n';
import { buildPickerCard } from './pickerCard';

export function showCrashScreen(): void {
  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 z-[10001] flex items-center justify-center overflow-y-auto bg-kane-scrim p-4 font-sans';
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', t('hub.crashTitle'));
  // Phaser would cancel Enter and Space here if the game had captured them.
  overlay.addEventListener('keydown', (event) => event.stopPropagation());
  overlay.append(
    buildPickerCard({
      tag: t('hub.title'),
      title: t('hub.crashTitle'),
      body: t('hub.crashBody'),
      action: { label: t('hub.back'), onClick: () => window.location.assign('/') },
    }),
  );
  document.body.append(overlay);
  overlay.querySelector('button')?.focus();
}
