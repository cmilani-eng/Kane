/**
 * Movie Animator — checks a line a player typed for a speech bubble. It tidies the text, cuts
 * it to bubble length and turns it away if it holds a rude word (English, Portuguese or
 * Spanish), a web address or a string of digits that could be a phone number. A word list can
 * only catch what is on it; it is a first line of defence, not a moderator.
 *
 * Called by: MovieAnimatorScene.ts, movieStore.ts
 * Tested by: movieWords.test.ts
 */
import { SPEECH_TEXT_MAX } from './movieRules';

/** Blocked wherever they appear inside a word. */
const STEMS = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'penis', 'vagina', 'whore', 'slut', 'bastard', 'nigg', 'faggot',
  'retard', 'porn', 'nazi', 'hitler', 'bollock', 'piss', 'boob', 'jizz', 'dildo', 'orgasm', 'masturb', 'molest',
  'pedophil', 'paedo', 'suicid', 'asshol', 'arsehol', 'dumbass', 'jackass', 'motherf', 'blowjob', 'handjob',
  // Portuguese
  'merda', 'caralh', 'fodid', 'fudid', 'buceta', 'boceta', 'cuzao', 'arrombad', 'punhet', 'filhodaput',
  // Spanish
  'mierd', 'jodid', 'coñ', 'cabron', 'pendej', 'gilipoll', 'chinga', 'maricon', 'hijoput', 'hijueput',
];

/** Blocked only as a whole word, because they sit inside harmless ones ("class", "grape", "computador"). */
const WORDS = new Set([
  'ass', 'asses', 'arse', 'cum', 'fag', 'fags', 'tit', 'tits', 'hoe', 'hoes', 'sex', 'sexy', 'sexo', 'kys', 'anal', 'anus',
  'cock', 'cocks', 'rape', 'raped', 'rapist', 'wank', 'wanker', 'wankers', 'wanking', 'twat', 'twats', 'fck', 'fuk', 'fuc',
  'sht', 'btch', 'wtf', 'stfu', 'milf', 'nude', 'nudes', 'horny', 'crap',
  'puta', 'putas', 'puto', 'putos', 'porra', 'foda', 'fodas', 'foder', 'viado', 'cu', 'cacete', 'bosta', 'vadia',
  'joder', 'carajo', 'culo', 'verga', 'zorra', 'marica',
]);

/** Blocked as a run of words. */
const PHRASES = ['kill yourself', 'kill urself', 'kill your self', 'go die'];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/** Lower case, accents off (ñ kept), look-alike digits and signs turned back into letters. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/(?<!n)[\u0300-\u036f]|(?<=n)[\u0300-\u0302\u0304-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[013457@$!]/g, (ch) => LEET[ch] ?? ch);
}

const squeeze = (word: string): string => word.replace(/(.)\1+/g, '$1');
const SQUEEZABLE = STEMS.filter((stem) => squeeze(stem) === stem);

function rudeWord(word: string): boolean {
  if (!word) return false;
  if (WORDS.has(word) || WORDS.has(squeeze(word))) return true;
  if (STEMS.some((stem) => word.includes(stem))) return true;
  // "fuuuck": the same word with its letters held down.
  const tight = squeeze(word);
  return tight !== word && SQUEEZABLE.some((stem) => tight.includes(stem));
}

/** True when a line holds something a speech bubble should not carry. */
export function isRude(text: string): boolean {
  const folded = fold(text);
  const words = folded.split(/[^a-zñ]+/).filter(Boolean);
  if (words.some(rudeWord)) return true;
  // "f u c k": single letters spelt out are read as one word.
  let spelt = '';
  for (const word of [...words, '--']) {
    if (word.length === 1) {
      spelt += word;
      continue;
    }
    if (spelt.length > 2 && rudeWord(spelt)) return true;
    spelt = '';
  }
  const spaced = words.join(' ');
  return PHRASES.some((phrase) => spaced.includes(phrase));
}

/** True for a web address, an @ handle or enough digits to be a phone number. */
function sharesContact(text: string): boolean {
  if (/@|https?:|www\.|\.(com|net|org|io|gg|tv|co)\b/i.test(text)) return true;
  return (text.match(/\d/g)?.length ?? 0) >= 6;
}

/**
 * A typed line made ready for a speech bubble, or null when it is empty or not appropriate.
 * The same check runs again when a saved movie is read back.
 */
export function cleanLine(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SPEECH_TEXT_MAX)
    .trim();
  if (!text) return null;
  if (isRude(text) || sharesContact(text)) return null;
  return text;
}
