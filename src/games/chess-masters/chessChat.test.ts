/** Chess Masters — bot chat: tone detection and level-specific replies. */
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, LOCALES, resetLocaleForTests, setLocale, t } from '../../i18n';
import {
  QUICK_CHAT,
  allPrivacyKeys,
  allReplyKeys,
  appendChat,
  botReply,
  detectTone,
  formatChatHistory,
  privacyReply,
  quickMessage,
} from './chessChat';
import { LEVELS } from './chessUpgrades';

afterEach(() => resetLocaleForTests());

describe('detectTone', () => {
  it('reads mean lines', () => {
    expect(detectTone("you're trash")).toBe('mean');
    expect(detectTone('bad move idiot')).toBe('mean');
    expect(detectTone('you suck')).toBe('mean');
  });

  it('reads compliments', () => {
    expect(detectTone('nice play')).toBe('compliment');
    expect(detectTone('well played')).toBe('compliment');
    expect(detectTone('gg thanks')).toBe('compliment');
  });

  it('falls back to neutral', () => {
    expect(detectTone('hello')).toBe('neutral');
    expect(detectTone('what is your plan')).toBe('neutral');
    expect(detectTone('   ')).toBe('neutral');
  });

  it('prefers mean when both kinds of words show up', () => {
    expect(detectTone('nice try, noob')).toBe('mean');
  });
});

describe('botReply', () => {
  it('uses the product lines for mean and compliment', () => {
    expect(botReply('easy', 'mean', 0)).toBe("I'm trying my best");
    expect(botReply('medium', 'mean', 0)).toBe('chill lil bro');
    expect(botReply('hard', 'mean', 0)).toBe('you sure about that');
    expect(botReply('easy', 'compliment', 0)).toBe('why thanks');
    expect(botReply('medium', 'compliment', 0)).toBe('umm...thanks?');
    expect(botReply('hard', 'compliment', 0)).toBe('I know');
  });

  it('varies the line by seed for the same tone and level', () => {
    for (const level of LEVELS) {
      const lines = new Set([0, 1, 2].map((seed) => botReply(level, 'neutral', seed)));
      expect(lines.size).toBe(3);
    }
  });

  it('keeps Easy soft, Medium casual and Hard cocky on mean replies', () => {
    const easy = botReply('easy', 'mean', 0).toLowerCase();
    const medium = botReply('medium', 'mean', 0).toLowerCase();
    const hard = botReply('hard', 'mean', 0).toLowerCase();
    expect(easy).toContain('trying');
    expect(medium).toContain('chill');
    expect(hard).toContain('sure');
  });
});

describe('quick chat and history', () => {
  it.each(LOCALES)('ships quick lines that match their tones in %s', (locale) => {
    setLocale(locale);
    for (const quick of QUICK_CHAT) {
      expect(detectTone(quickMessage(quick.key)), `${locale} ${quick.key}`).toBe(quick.tone);
    }
  });

  it('keeps the last lines only', () => {
    let history = appendChat([], { speaker: 'you', text: 'hi' });
    for (let i = 0; i < 12; i++) history = appendChat(history, { speaker: 'bot', text: `r${i}` });
    expect(history).toHaveLength(8);
    expect(history[0]?.text).toBe('r4');
  });

  it('formats an empty box and a short exchange', () => {
    expect(formatChatHistory([], 'Computer · Easy')).toBe(t('chess.chat.empty'));
    const text = formatChatHistory(
      [
        { speaker: 'you', text: 'nice play' },
        { speaker: 'bot', text: 'why thanks' },
      ],
      'Computer · Easy',
    );
    expect(text).toContain('You: nice play');
    expect(text).toContain('Computer · Easy: why thanks');
  });
});

describe('catalogs', () => {
  it.each(LOCALES)('holds every chat reply key in %s', (locale) => {
    setLocale(locale);
    const catalog = CATALOGS[locale];
    for (const key of allReplyKeys()) {
      expect(catalog[key], key).toBeTruthy();
      expect(catalog[key]!.length).toBeLessThanOrEqual(48);
    }
    for (const quick of QUICK_CHAT) expect(catalog[quick.key]).toBeTruthy();
  });
});

describe('privacyReply', () => {
  it.each(LOCALES)('has three different reminders in %s, each short enough for the bubble', (locale) => {
    setLocale(locale);
    const catalog = CATALOGS[locale];
    const lines = new Set([0, 1, 2].map((seed) => privacyReply(seed)));
    expect(lines.size).toBe(3);
    for (const key of allPrivacyKeys()) {
      expect(catalog[key], `${locale} ${key}`).toBeTruthy();
      expect(catalog[key]!.length).toBeLessThanOrEqual(80);
    }
  });

  it('wraps any seed onto a reminder', () => {
    expect(privacyReply(-7)).toBeTruthy();
    expect(privacyReply(2 ** 31 - 1)).toBeTruthy();
  });
});
