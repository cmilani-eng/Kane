/** Chess Masters — the talking bot client: when it is available and how replies are read. */
import { describe, expect, it } from 'vitest';
import { botAvailable, readBotAnswer } from './chessBotLlm';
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
