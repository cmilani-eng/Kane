/**
 * Chess Masters — what the computer says when you type to it. Easy, Medium and Hard keep
 * different voices. The line follows what was written (a jab, a compliment, a greeting, a
 * question, talk about the game, or anything else) and how many times that kind of line has
 * already been used, so the answer changes. It is chosen on the device: a match never waits
 * on a network call.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessTalk.test.ts
 */
import { t, type MessageKey } from '../../i18n';
import type { Level } from './chessUpgrades';

export type TalkTone = 'mean' | 'kind' | 'greet' | 'ask' | 'play' | 'other';

const MEAN =
  /\b(suck|sucks|stupid|idiot|idiota|dumb|trash|garbage|rubbish|loser|noob|useless|pathetic|annoying|worst|terrible|awful|moron|fool|hate|clown|hopeless|jerk|nasty|boring|burro|lixo|horrivel|pessimo|inutil|odio|odeio|estupido|estupida|basura|horrible|imbecil)\b|\bshut\s*up\b|\bcala a boca\b|\bcallate\b|\byou(?:'re| are)?\s+(?:so\s+)?(?:bad|mean|rude|weak|slow)\b|\bso bad\b|\bbad bot\b|\bvoce e ruim\b|\beres malo\b/;

const KIND =
  /\b(thanks|thank you|ty|good|nice|great|awesome|amazing|wow|brilliant|gg|love|clever|smart|cool|fun|best|congrats|sorry|valeu|obrigado|obrigada|parabens|gracias|genial|not bad|bom jogo|boa jogada|bien jugado|well played)\b/;

const GREET =
  /^(?:hi|hello|hey|hiya|howdy|yo|sup|oi|ola|hola|buenas|hey there|hi there|good morning|good evening|good afternoon|bom dia|boa tarde|boa noite|buenos dias|buenas tardes|buenas noches)\b/;

const ASK = /^(?:what|why|how|when|who|where|which|can you|do you|o que|por que|como|cuando|por que|que)\b/;

const PLAY =
  /\b(move|moves|chess|check|mate|castle|castling|pawn|knight|bishop|rook|queen|king|resign|blunder|capture|xeque|jaque|peao|cavalo|dama|rei|torre|bispo|jugada|pieza|enroque)\b/;

/** Lower case, accents folded, so "Péssimo" and "pessimo" are the same jab. */
export function foldTalk(message: string): string {
  return message
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}?']+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Which kind of answer fits this message. */
export function talkTone(message: string): TalkTone {
  const text = foldTalk(message);
  if (!text) return 'other';
  if (MEAN.test(text)) return 'mean';
  if (GREET.test(text) && text.length <= 40 && !text.includes('?')) return 'greet';
  if (KIND.test(text)) return 'kind';
  if (text.includes('?') || ASK.test(text)) return 'ask';
  if (PLAY.test(text)) return 'play';
  return 'other';
}

const LINES: Record<Level, Record<TalkTone, readonly MessageKey[]>> = {
  easy: {
    mean: ['chess.talk.easy.mean.0', 'chess.talk.easy.mean.1', 'chess.talk.easy.mean.2'],
    kind: ['chess.talk.easy.kind.0', 'chess.talk.easy.kind.1', 'chess.talk.easy.kind.2'],
    greet: ['chess.talk.easy.greet.0', 'chess.talk.easy.greet.1', 'chess.talk.easy.greet.2'],
    ask: ['chess.talk.easy.ask.0', 'chess.talk.easy.ask.1', 'chess.talk.easy.ask.2'],
    play: ['chess.talk.easy.play.0', 'chess.talk.easy.play.1', 'chess.talk.easy.play.2'],
    other: ['chess.talk.easy.other.0', 'chess.talk.easy.other.1', 'chess.talk.easy.other.2'],
  },
  medium: {
    mean: ['chess.talk.medium.mean.0', 'chess.talk.medium.mean.1', 'chess.talk.medium.mean.2'],
    kind: ['chess.talk.medium.kind.0', 'chess.talk.medium.kind.1', 'chess.talk.medium.kind.2'],
    greet: ['chess.talk.medium.greet.0', 'chess.talk.medium.greet.1', 'chess.talk.medium.greet.2'],
    ask: ['chess.talk.medium.ask.0', 'chess.talk.medium.ask.1', 'chess.talk.medium.ask.2'],
    play: ['chess.talk.medium.play.0', 'chess.talk.medium.play.1', 'chess.talk.medium.play.2'],
    other: ['chess.talk.medium.other.0', 'chess.talk.medium.other.1', 'chess.talk.medium.other.2'],
  },
  hard: {
    mean: ['chess.talk.hard.mean.0', 'chess.talk.hard.mean.1', 'chess.talk.hard.mean.2'],
    kind: ['chess.talk.hard.kind.0', 'chess.talk.hard.kind.1', 'chess.talk.hard.kind.2'],
    greet: ['chess.talk.hard.greet.0', 'chess.talk.hard.greet.1', 'chess.talk.hard.greet.2'],
    ask: ['chess.talk.hard.ask.0', 'chess.talk.hard.ask.1', 'chess.talk.hard.ask.2'],
    play: ['chess.talk.hard.play.0', 'chess.talk.hard.play.1', 'chess.talk.hard.play.2'],
    other: ['chess.talk.hard.other.0', 'chess.talk.hard.other.1', 'chess.talk.hard.other.2'],
  },
};

/** The computer's answer. `nth` walks through that voice's lines for this kind of message. */
export function botReply(level: Level, message: string, nth = 0): string {
  const text = message.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!text) return t('chess.talk.empty');
  const lines = LINES[level][talkTone(text)];
  const index = ((nth % lines.length) + lines.length) % lines.length;
  return t(lines[index]!);
}
