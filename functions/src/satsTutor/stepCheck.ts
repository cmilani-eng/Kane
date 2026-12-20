/**
 * stepCheck: rejects Owl explanations whose working is wrong or muddled, before a child sees it.
 *
 * The model's steps are free text, so this only checks what can be checked mechanically:
 * - Every written calculation ("347 × 6 = 2,082", "25% of 360 = 90", "2 1/4 = 9/4") must be
 *   true. Shorthand such as "10% = 36" or "1/4 = 5" counts as true only when it is that part of
 *   a number already in play (the question, the answer or an earlier step).
 * - No number may come out of nowhere: every number in a step must be in the question or the
 *   correct answer, in an earlier step, or in a true calculation in the same step. Small numbers
 *   (0 to 12), powers of ten, place-value parts (20 and 6 from 26) and decimal shifts (34 from
 *   3.4) are always allowed.
 * - The last step must give the correct answer.
 * - At least one calculation must be shown.
 *
 * It cannot tell whether a correct calculation is the right one to do; the prompt asks the model
 * to write each step as one calculation so that as much as possible is checkable.
 *
 * Called by parseTutorReply in tutorCore.ts. Tested by stepCheck.test.ts.
 */

const MINUSES = /[−–]/g;
const EPSILON = 1e-9;

/**
 * Normalise the text so the tokenizer sees one minus and one times sign. Operator words become
 * signs only when a number follows ("10, plus 1 = 11"), so "times tables" stays a phrase.
 */
function normalise(text: string): string {
  return text
    .replace(MINUSES, '-')
    // "3 840" (a space as the thousands separator) → "3840"; "2 1/4" stays a mixed number.
    .replace(/\b(\d{1,3})((?: \d{3})+)\b(?![\d/.])/g, (_m, head: string, groups: string) => head + groups.replace(/ /g, ''))
    // "9 ÷ 4 = 2 remainder 1" → "9 = 4 × 2 + 1", which can be checked.
    .replace(
      /(\d[\d,.]*)\s*÷\s*(\d[\d,.]*)\s*=\s*(\d[\d,.]*)\s*(?:remainder|rem|r)\s*(\d+)/gi,
      '$1 = $2 × $3 + $4',
    )
    .replace(/\bplus\s+(?:the\s+)?(?=[\d(])/gi, '+ ')
    .replace(/\b(?:minus|take away)\s+(?=[\d(])/gi, '- ')
    .replace(/\b(?:times|multiplied by)\s+(?=[\d(])/gi, '× ')
    .replace(/\bdivided by\s+(?=[\d(])/gi, '÷ ')
    .replace(/(\d)\s*[xX*]\s*(?=\d)/g, '$1 × ')
    .replace(/[£]/g, '');
}

type Token =
  | { kind: 'num'; value: number; percent: boolean; fraction: boolean }
  | { kind: 'op'; op: '+' | '-' | '×' | '÷' | '/' | 'of' }
  | { kind: 'paren'; open: boolean };

const NUMBER = /^(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/;

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let rest = expr.trim();
  while (rest.length) {
    const space = /^\s+/.exec(rest);
    if (space) {
      rest = rest.slice(space[0].length);
      continue;
    }
    // A mixed number: "2 1/4".
    const mixed = /^(\d+)\s+(\d+)\/(\d+)(?![\d.])/.exec(rest);
    if (mixed && Number(mixed[3]) !== 0) {
      const whole = Number(mixed[1]);
      tokens.push({ kind: 'num', value: whole + Number(mixed[2]) / Number(mixed[3]), percent: false, fraction: true });
      rest = rest.slice(mixed[0].length);
      continue;
    }
    // A simple fraction: "7/12" (kept as one number so "1/4 = 5" can be read as shorthand).
    const fraction = /^(\d+)\/(\d+)(?![\d.])/.exec(rest);
    if (fraction && Number(fraction[2]) !== 0) {
      tokens.push({ kind: 'num', value: Number(fraction[1]) / Number(fraction[2]), percent: false, fraction: true });
      rest = rest.slice(fraction[0].length);
      continue;
    }
    const number = NUMBER.exec(rest);
    if (number) {
      let value = Number(number[1]!.replace(/,/g, ''));
      rest = rest.slice(number[0].length);
      const percent = /^\s*%/.exec(rest);
      if (percent) {
        value /= 100;
        rest = rest.slice(percent[0].length);
      }
      tokens.push({ kind: 'num', value, percent: Boolean(percent), fraction: false });
      continue;
    }
    const of = /^of\b/.exec(rest);
    if (of) {
      tokens.push({ kind: 'op', op: 'of' });
      rest = rest.slice(of[0].length);
      continue;
    }
    const ch = rest[0]!;
    if (ch === '+' || ch === '-' || ch === '×' || ch === '÷' || ch === '/') tokens.push({ kind: 'op', op: ch });
    else if (ch === '(' || ch === ')') tokens.push({ kind: 'paren', open: ch === '(' });
    else return null;
    rest = rest.slice(1);
  }
  return tokens;
}

/** Recursive-descent evaluation: "of", ×, ÷ and / bind tighter than + and -. */
function evaluate(tokens: readonly Token[]): number | null {
  let i = 0;
  const peek = (): Token | undefined => tokens[i];
  const factor = (): number | null => {
    const t = peek();
    if (!t) return null;
    if (t.kind === 'op' && t.op === '-') {
      i++;
      const v = factor();
      return v === null ? null : -v;
    }
    if (t.kind === 'num') {
      i++;
      return t.value;
    }
    if (t.kind === 'paren' && t.open) {
      i++;
      const v = sum();
      const close = peek();
      if (v === null || !close || close.kind !== 'paren' || close.open) return null;
      i++;
      return v;
    }
    return null;
  };
  const product = (): number | null => {
    let v = factor();
    for (;;) {
      const t = peek();
      if (v === null || !t || t.kind !== 'op' || !['×', '÷', '/', 'of'].includes(t.op)) return v;
      i++;
      const r = factor();
      if (r === null) return null;
      if (t.op === '×' || t.op === 'of') v *= r;
      else if (r === 0) return null;
      else v /= r;
    }
  };
  const sum = (): number | null => {
    let v = product();
    for (;;) {
      const t = peek();
      if (v === null || !t || t.kind !== 'op' || (t.op !== '+' && t.op !== '-')) return v;
      i++;
      const r = product();
      if (r === null) return null;
      v = t.op === '+' ? v + r : v - r;
    }
  };
  const value = sum();
  return value !== null && i === tokens.length && Number.isFinite(value) ? value : null;
}

const close = (a: number, b: number, tolerance = EPSILON): boolean =>
  Math.abs(a - b) <= Math.max(tolerance, EPSILON * Math.max(1, Math.abs(a), Math.abs(b)));

/** Allowed rounding when the result is written as a decimal with 2+ places (1/3 = 0.33). */
function rounding(expr: string): number {
  const decimals = /^\s*-?\d[\d,]*\.(\d{2,})\s*$/.exec(expr);
  return decimals ? 0.5 * 10 ** -decimals[1]!.length : EPSILON;
}

// What may sit either side of "=": digits, operators, brackets, %, spaces and the word "of".
const ARITH = String.raw`(?:[0-9.,+\-×÷/()%\s]|\bof\b)`;
const TRAILING = new RegExp(`${ARITH}+$`);
const LEADING = new RegExp(`^${ARITH}+`);

/** Trim sentence punctuation and stray words' leftovers from an expression's edges. */
function trimExpr(expr: string): string {
  return expr
    .replace(/^[\s,.]+|[\s,.]+$/g, '')
    .replace(/^of\b\s*/, '')
    .replace(/\s*\bof$/, '')
    .trim();
}

interface Equation {
  readonly left: string;
  readonly right: string;
}

/** The "a = b" pairs in a piece of text, chains ("a = b = c") included. */
export function findEquations(text: string): Equation[] {
  const parts = normalise(text).split('=');
  const found: Equation[] = [];
  for (let k = 0; k + 1 < parts.length; k++) {
    // ", " and ". " end a clause ("Multiply by 6, 347 × 6 = …"), unlike "9,022" and "3.4".
    const left = trimExpr((TRAILING.exec(parts[k]!)?.[0] ?? '').split(/[,.]\s+/).pop() ?? '');
    const right = trimExpr((LEADING.exec(parts[k + 1]!)?.[0] ?? '').split(/[,.]\s+/)[0] ?? '');
    if (/\d/.test(left) && /\d/.test(right)) found.push({ left, right });
  }
  return found;
}

/** Every number written in the text (absolute values), fractions split into their parts. */
export function numbersIn(text: string): string[] {
  return [...normalise(text).matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, ''));
}

/** "3.40" and "340" and "34" share the signature "34": the same digits shifted by a power of ten. */
const signature = (n: string): string => n.replace('.', '').replace(/^0+/, '').replace(/0+$/, '') || '0';

/** 347 → 300, 40, 7 (and 347 itself): the parts column methods split a number into. */
function placeParts(n: string): string[] {
  const whole = n.split('.')[0]!;
  return [...whole].map((d, i) => d + '0'.repeat(whole.length - 1 - i)).filter((p) => !/^0+$/.test(p));
}

const ALWAYS_FINE = (n: string): boolean => {
  const v = Number(n);
  return (Number.isInteger(v) && v <= 12) || /^10*$/.test(n);
};

const isBare = (tokens: readonly Token[]): boolean => tokens.length === 1 && tokens[0]!.kind === 'num';

/**
 * True, false, or null when a side cannot be read (then the equation is not judged).
 * "10% = 36" and "1/4 = 5" are true when they are that part of a known number.
 */
function judge(eq: Equation, known: ReadonlySet<string>): boolean | null {
  const lt = tokenize(eq.left);
  const rt = tokenize(eq.right);
  if (!lt || !rt) return null;
  const l = evaluate(lt);
  const r = evaluate(rt);
  if (l === null || r === null) return null;
  if (close(l, r, Math.max(rounding(eq.left), rounding(eq.right)))) return true;
  const shorthand = (part: readonly Token[], value: number, other: number): boolean => {
    if (!isBare(part)) return false;
    const t = part[0] as Extract<Token, { kind: 'num' }>;
    if (!t.percent && !t.fraction) return false;
    return [...known].some((k) => close(value * Number(k), other));
  };
  return shorthand(lt, l, r) || shorthand(rt, r, l);
}

export interface StepInput {
  readonly question: string;
  readonly correct: string;
}

/** null when the working is fine, otherwise the reason it is rejected. */
export function checkWorking(steps: readonly string[], tip: string, req: StepInput): string | null {
  const answer = (t: string): string => t.replace(MINUSES, '-').replace(/[\s,£]/g, '');
  const last = steps[steps.length - 1] ?? '';
  if (!answer(last).includes(answer(req.correct))) return 'last step must give the answer';

  const known = new Set<string>([...numbersIn(req.question), ...numbersIn(req.correct)]);
  let shown = 0;
  for (const step of steps) {
    const local = new Set<string>();
    for (const eq of findEquations(step)) {
      const verdict = judge(eq, known);
      if (verdict === false) return `wrong calculation: ${eq.left} = ${eq.right}`;
      if (verdict === true) {
        shown++;
        for (const n of [...numbersIn(eq.left), ...numbersIn(eq.right)]) local.add(n);
      }
    }
    const signatures = new Set([...known, ...local].map(signature));
    const parts = new Set([...known, ...local].flatMap(placeParts));
    for (const n of numbersIn(step)) {
      if (ALWAYS_FINE(n) || known.has(n) || local.has(n) || parts.has(n) || signatures.has(signature(n))) continue;
      return `number from nowhere: ${n}`;
    }
    for (const n of numbersIn(step)) known.add(n);
  }
  for (const eq of findEquations(tip)) {
    if (judge(eq, known) === false) return `wrong calculation in tip: ${eq.left} = ${eq.right}`;
  }
  if (shown === 0) return 'no working shown';
  return null;
}
