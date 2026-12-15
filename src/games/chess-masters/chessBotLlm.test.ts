/** Chess Masters — the talking bot client: when it is available and how replies are read. */
import { describe, expect, it } from 'vitest';
import { CHESS_LLM_BOT_ENABLED, botAvailable, failureWord, readBotAnswer, testerNote, testerSwitch } from './chessBotLlm';
import type { KaneAuthUser } from '../../firebase/types';

const user = (over: Partial<KaneAuthUser> = {}): KaneAuthUser =>
  ({ uid: 'u1', isAnonymous: false, provider: 'email', ...over }) as KaneAuthUser;

describe('botAvailable', () => {
  it('needs the switch on', () => {
    expect(botAvailable(false, user())).toBe(false);
    expect(botAvailable(true, user())).toBe(true);
  });

  it('needs a cloud account, guests included, and never a signed-out player', () => {
    expect(botAvailable(true, null)).toBe(false);
    expect(botAvailable(true, user({ provider: 'anonymous', isAnonymous: true }))).toBe(true);
  });
});

describe('readBotAnswer', () => {
  it('reads a line and tidies it', () => {
    expect(readBotAnswer({ line: '  Oh,   brilliant.  ' })).toEqual({ kind: 'line', line: 'Oh, brilliant.' });
  });

  it('reads the privacy flag', () => {
    expect(readBotAnswer({ privacy: true })).toEqual({ kind: 'privacy' });
  });

  it.each([
    ['nothing', null],
    ['text', 'hello'],
    ['an empty object', {}],
    ['a non-text line', { line: 4 }],
    ['an empty line', { line: '   ' }],
    ['a line that is too long', { line: 'a'.repeat(91) }],
    ['markup', { line: '<b>hi</b>' }],
    ['a false privacy flag and no line', { privacy: false }],
  ])('returns null for %s', (_label, data) => {
    expect(readBotAnswer(data)).toBeNull();
  });
});

describe('the talking bot is off by default', () => {
  it('ships switched off for every player', () => {
    expect(CHESS_LLM_BOT_ENABLED).toBe(false);
  });
});

describe('testerSwitch', () => {
  const memory = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };

  it('is off unless asked', () => {
    expect(testerSwitch('', memory())).toBe(false);
    expect(testerSwitch('?game=chess-masters', memory())).toBe(false);
    expect(testerSwitch('?chessbot=maybe', memory())).toBe(false);
  });

  it('turns on with ?chessbot=on and remembers it in this browser', () => {
    const storage = memory();
    expect(testerSwitch('?game=chess-masters&chessbot=on', storage)).toBe(true);
    expect(testerSwitch('', storage)).toBe(true);
  });

  it('turns off again with ?chessbot=off', () => {
    const storage = memory();
    testerSwitch('?chessbot=on', storage);
    expect(testerSwitch('?chessbot=off', storage)).toBe(false);
    expect(testerSwitch('', storage)).toBe(false);
  });

  it('stays off when there is no storage or it throws', () => {
    expect(testerSwitch('?chessbot=on', null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => undefined,
    };
    expect(testerSwitch('?chessbot=on', broken)).toBe(false);
  });
});

describe('testerNote', () => {
  it('is silent for everyone who is not a tester', () => {
    expect(testerNote(false, true, 'unavailable')).toBeNull();
    expect(testerNote(false, false, null)).toBeNull();
  });

  it('tells a tester why a canned line was used', () => {
    expect(testerNote(true, false, null)).toBe('signed out');
    expect(testerNote(true, true, 'unavailable')).toBe('unavailable');
    expect(testerNote(true, true, null)).toBe('no answer');
  });
});

describe('failureWord', () => {
  it('shortens a Firebase function error code and copes with anything else', () => {
    expect(failureWord({ code: 'functions/unavailable' })).toBe('unavailable');
    expect(failureWord({ code: 'functions/resource-exhausted' })).toBe('resource-exhausted');
    expect(failureWord(new Error('boom'))).toBe('error');
    expect(failureWord(null)).toBe('error');
    expect(failureWord({ code: '' })).toBe('error');
  });
});
