/**
 * The suggestion box: a player types an idea and it goes to the owner's admin panel.
 *
 * Called by: ../scenes/GamePickerScene.ts (loaded on demand: it needs Firebase)
 */
import { t } from '../../i18n';
import { IDEA_MAX, sendIdea, socialReady } from '../../social/social';
import {
  el,
  openHubSheet,
  SHEET_INPUT,
  SHEET_NOTE,
  SHEET_PRIMARY,
  sheetButton,
  type HubSheet,
  type HubSheetOptions,
} from './hubSheet';

export function showIdeasPanel({ onClose }: HubSheetOptions): HubSheet {
  const sheet = openHubSheet('kane-ideas', 'ideas.title', onClose);
  if (!socialReady()) {
    sheet.content.append(el('p', SHEET_NOTE, t('social.offline')));
    return sheet;
  }
  const label = el('label', 'mt-3 mb-1 block text-sm font-extrabold', t('ideas.label'));
  label.htmlFor = 'kane-idea';
  const text = el('textarea', `${SHEET_INPUT} min-h-32 resize-y py-2`);
  text.id = 'kane-idea';
  text.maxLength = IDEA_MAX;
  const status = el('p', `${SHEET_NOTE} min-h-5`);
  status.setAttribute('role', 'status');
  const send = sheetButton(t('ideas.send'), `${SHEET_PRIMARY} mt-3 w-full`, async () => {
    try {
      const sent = await sendIdea(text.value);
      status.textContent = t(sent ? 'ideas.sent' : 'ideas.bad');
      if (sent) text.value = '';
      else text.focus();
    } catch (error) {
      console.warn('[KANE] suggestion not sent', error);
      status.textContent = t('social.failed');
    }
  });
  sheet.content.append(el('p', SHEET_NOTE, t('ideas.body')), label, text, send, status);
  return sheet;
}
