/**
 * Chess Masters — chat with the computer. The player can type free text or tap a quick line;
 * the bot classifies the tone (mean, compliment or neutral) and answers in the voice of its
 * level: Easy is soft, Medium is casual, Hard is cocky.
 *
 * Called by: ChessMastersScene.ts, chessPanels.ts
 * Tested by: src/games/chess-masters/chessChat.test.ts
 */
import { t, type MessageKey } from '../../i18n';
import type { Level } from './chessUpgrades';

export type ChatTone = 'mean' | 'compliment' | 'neutral';
export type ChatSpeaker = 'you' | 'bot';

export interface ChatLine {
  speaker: ChatSpeaker;
  text: string;
}

/** How many lines the chat box keeps on screen. */
export const CHAT_HISTORY_LIMIT = 8;

/** Variants per tone and level — the first of each set is the line the product asked for. */
const REPLY_COUNT = 3;

const MEAN_WORDS =
  /\b(stupid|suck(?:s|ed)?|trash|noob|idiot|dumb|garbage|awful|pathetic|hate|loser|useless|terrible|worst|cry|shut\s*up|bad|weak|easy|hopeless|clown|scrap|lame|borracho|idiota|tonto|estúpido|estúpida|lixo|burro|otário|merda|desastre|basura)\b/i;

const COMPLIMENT_WORDS =
  /\b(good|nice|great|awesome|amazing|smart|brilliant|excellent|love|skill(?:ed)?|well\s*played|gg|thanks|thank\s*you|pro|best|legend|clutch|strong|impressive|solid|beauty|bom|boa|buena|bueno|obrigad[oa]|gracias|genial|increíble|increible|crack)\b/i;

/** Quick chips the player can send without typing. Tone must match detectTone for each. */
export const QUICK_CHAT: readonly { key: MessageKey; tone: ChatTone }[] = [
  { key: 'chess.chat.quick.nice', tone: 'compliment' },
  { key: 'chess.chat.quick.mean', tone: 'mean' },
  { key: 'chess.chat.quick.luck', tone: 'neutral' },
  { key: 'chess.chat.quick.hmm', tone: 'neutral' },
];

export function detectTone(text: string): ChatTone {
  const cleaned = text.trim();
  if (!cleaned) return 'neutral';
  if (MEAN_WORDS.test(cleaned)) return 'mean';
  if (COMPLIMENT_WORDS.test(cleaned)) return 'compliment';
  return 'neutral';
}

function replyKey(level: Level, tone: ChatTone, index: number): MessageKey {
  return `chess.chat.reply.${tone}.${level}.${index}` as MessageKey;
}

/** Pick a reply for this level and tone. `seed` chooses among the variants (0 is the product line). */
export function botReply(level: Level, tone: ChatTone, seed: number): string {
  const pick = Math.abs(seed | 0) % REPLY_COUNT;
  return t(replyKey(level, tone, pick));
}

/** Variants of the privacy reminder the bot shows when a message looked personal. */
const PRIVACY_COUNT = 3;

const privacyKey = (index: number): MessageKey => `chess.chat.privacy.${index}` as MessageKey;

/** The reminder shown instead of an answer when the talking bot says a message looked personal. */
export function privacyReply(seed: number): string {
  return t(privacyKey(Math.abs(seed | 0) % PRIVACY_COUNT));
}

/** Every reply key the catalogs must hold (used by tests). */
export function allReplyKeys(): MessageKey[] {
  const levels: Level[] = ['easy', 'medium', 'hard'];
  const tones: ChatTone[] = ['mean', 'compliment', 'neutral'];
  return tones.flatMap((tone) => levels.flatMap((level) => Array.from({ length: REPLY_COUNT }, (_, i) => replyKey(level, tone, i))));
}

/** The privacy reminder keys the catalogs must hold (used by tests). */
export function allPrivacyKeys(): MessageKey[] {
  return Array.from({ length: PRIVACY_COUNT }, (_, i) => privacyKey(i));
}

export function appendChat(history: readonly ChatLine[], line: ChatLine): ChatLine[] {
  return [...history, line].slice(-CHAT_HISTORY_LIMIT);
}

export function formatChatHistory(history: readonly ChatLine[], botName: string): string {
  if (!history.length) return t('chess.chat.empty');
  return history
    .map((line) => t(line.speaker === 'you' ? 'chess.chat.youSaid' : 'chess.chat.botSaid', { who: botName, text: line.text }))
    .join('\n');
}

export function quickMessage(key: MessageKey): string {
  return t(key);
}
