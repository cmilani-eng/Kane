/** Chess Masters — bot chat: tone detection and level-specific replies. */
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGS, LOCALES, resetLocaleForTests, setLocale, t } from '../../i18n';
import {
  CHAT_HISTORY_LIMIT,
  HISTORY_INTERACTIONS,
  QUICK_CHAT,
  allPrivacyKeys,
  allReplyKeys,
  appendChat,
  botReply,
  detectTone,
  formatChatHistory,
  lastInteractions,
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
    for (let i = 0; i < 20; i++) history = appendChat(history, { speaker: 'bot', text: `r${i}` });
    expect(history).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(history[0]?.text).toBe(`r${20 - CHAT_HISTORY_LIMIT}`);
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

describe('lastInteractions', () => {
  const you = (text: string) => ({ speaker: 'you' as const, text });
  const bot = (text: string) => ({ speaker: 'bot' as const, text });

  it('keeps room for five whole interactions', () => {
    expect(HISTORY_INTERACTIONS).toBe(5);
    expect(CHAT_HISTORY_LIMIT).toBeGreaterThanOrEqual(HISTORY_INTERACTIONS * 2);
  });

  it('returns everything while there are fewer than five interactions', () => {
    const history = [you('hi'), bot('hello'), bot('nice knight')];
    expect(lastInteractions(history)).toEqual(history);
    expect(lastInteractions([])).toEqual([]);
  });

  it('pairs a player line with the bot reply, and counts a remark the bot made on its own as one', () => {
    const history = [you('a'), bot('A'), bot('unprompted'), you('b'), bot('B')];
    expect(lastInteractions(history, 2)).toEqual([bot('unprompted'), you('b'), bot('B')]);
    expect(lastInteractions(history, 1)).toEqual([you('b'), bot('B')]);
  });

  it('drops the oldest interactions beyond five, never cutting one in half', () => {
    const history = Array.from({ length: 7 }, (_, i) => [you(`q${i}`), bot(`a${i}`)]).flat();
    const shown = lastInteractions(history);
    expect(shown).toHaveLength(10);
    expect(shown[0]).toEqual(you('q2'));
    expect(shown.at(-1)).toEqual(bot('a6'));
  });

  it('shows a player line still waiting for its reply', () => {
    expect(lastInteractions([you('a'), bot('A'), you('b')])).toEqual([you('a'), bot('A'), you('b')]);
  });
});
