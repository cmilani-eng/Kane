/** What you type, and how Easy, Medium and Hard answer it. */
import { afterEach, describe, expect, it } from 'vitest';
import { resetLocaleForTests, setLocale } from '../../i18n';
import { botReply, talkTone } from './chessTalk';

afterEach(() => resetLocaleForTests());

describe('what the message is', () => {
  it('hears a jab, a compliment, a greeting, a question and talk about the game', () => {
    expect(talkTone('you suck')).toBe('mean');
    expect(talkTone('You are awful')).toBe('mean');
    expect(talkTone('idiota')).toBe('mean');
    expect(talkTone('Péssimo')).toBe('mean');
    expect(talkTone('thanks, nice move')).toBe('kind');
    expect(talkTone('not bad')).toBe('kind');
    expect(talkTone('hello')).toBe('greet');
    expect(talkTone('hi you suck')).toBe('mean');
    expect(talkTone('where is the queen?')).toBe('ask');
    expect(talkTone('I will castle')).toBe('play');
    expect(talkTone('hmm')).toBe('other');
  });
});

describe('the three voices', () => {
  it('answers a jab the way that level would', () => {
    expect(botReply('easy', 'you are awful')).toBe("Listen, I'm trying my best.");
    expect(botReply('medium', 'you are awful')).toBe('Chill out.');
    expect(botReply('hard', 'you are awful')).toBe('You sure about that?');
  });

  it('changes the line when the same kind of message comes around again', () => {
    const first = botReply('medium', 'you suck', 0);
    const second = botReply('medium', 'you are terrible', 1);
    expect(first).toBe('Chill out.');
    expect(second).not.toBe(first);
    expect(botReply('hard', 'hello')).not.toBe(botReply('easy', 'hello'));
  });

  it('asks for words when the box is empty, and speaks the language in use', () => {
    expect(botReply('easy', '   ')).toBe('Type something first.');
    setLocale('pt-BR');
    expect(botReply('easy', 'voce e ruim')).toBe('Olha, eu estou tentando o meu melhor.');
    setLocale('es');
    expect(botReply('hard', 'eres malo')).toBe('¿Seguro de eso?');
  });
});
