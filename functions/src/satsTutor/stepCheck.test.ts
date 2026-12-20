import { describe, expect, it } from 'vitest';
import { checkWorking, findEquations, numbersIn } from './stepCheck';

const q = (question: string, correct: string) => ({ question, correct });

describe('checkWorking accepts clear, correct working', () => {
  it.each<[string, { question: string; correct: string }, string[], string?]>([
    [
      'long multiplication split by place value',
      q('347 × 26 =', '9,022'),
      ['Split 26 into 20 and 6.', '347 × 6 = 2,082 and 347 × 20 = 6,940.', '2,082 + 6,940 = 9,022'],
    ],
    [
      'percentages with shorthand',
      q('25% of 360 =', '90'),
      ['Find 10%: 360 ÷ 10 = 36', 'Then 20% = 36 × 2 = 72 and 5% = 36 ÷ 2 = 18', 'So 25% = 72 + 18 = 90'],
    ],
    [
      'fractions with different denominators',
      q('2 1/4 − 1 2/3 =', '7/12'),
      ['Make improper fractions: 2 1/4 = 9/4 and 1 2/3 = 5/3', 'Use twelfths: 9/4 = 27/12 and 5/3 = 20/12', '27/12 − 20/12 = 7/12'],
    ],
    ['order of operations', q('6 + 4 × 5 =', '26'), ['Multiply first: 4 × 5 = 20', 'Then add: 6 + 20 = 26']],
    ['negative numbers', q('-7 + 12 =', '5'), ['Start at -7 and count on 12: -7 + 12 = 5', 'The answer is 5']],
    ['decimals by shifting', q('3.4 × 2.5 =', '8.5'), ['Ignore the points: 34 × 25 = 850', 'Two decimal places in total, so 850 becomes 8.5']],
    ['fractions of amounts with shorthand', q('3/4 of 20 =', '15'), ['Find 1/4: 20 ÷ 4 = 5', 'So 3/4 = 3 × 5 = 15']],
    ['an x for times and a calculation in the tip', q('12 × 15 =', '180'), ['12 x 10 = 120 and 12 x 5 = 60', '120 + 60 = 180'], 'Remember 12 × 5 = 60'],
    [
      'a carry written in words (seen live)',
      q('7.25 + 3.8 =', '11.05'),
      ['Add hundredths: 0.05 + 0.00 = 0.05', 'Add tenths: 0.2 + 0.8 = 1.0', 'Add ones and carry: 7 + 3 = 10, plus 1 = 11', 'Write the answer: 11.05'],
    ],
    ['"plus the 1" (seen live)', q('7.25 + 3.8 =', '11.05'), ['Add tenths: 0.2 + 0.8 = 1.0', 'Add ones: 7 + 3 = 10, plus the 1 = 11', 'So 11.05']],
    [
      'a space as the thousands separator (seen live)',
      q('128 × 34 =', '4,352'),
      ['Multiply 128 × 4 = 512', 'Multiply 128 × 30 = 3 840', 'Add 512 + 3 840 = 4 352'],
    ],
    [
      'short division with remainders (seen live)',
      q('936 ÷ 4 =', '234'),
      ['Divide 9 by 4: 9 ÷ 4 = 2 remainder 1', 'Bring down 3: 13 ÷ 4 = 3 r 1', 'Bring down 6: 16 ÷ 4 = 4', 'Write the answer: 234'],
    ],
    ['operator words', q('9 × 6 =', '54'), ['9 times 6 = 54, or 6 multiplied by 9 = 54', 'So 54']],
    ['a rounded decimal', q('1 ÷ 3 =', '0.33'), ['1 ÷ 3 = 0.33 to two decimal places', 'So the answer is 0.33']],
  ])('%s', (_label, req, steps, tip = '') => {
    expect(checkWorking(steps, tip, req)).toBeNull();
  });
});

describe('checkWorking rejects muddled or wrong working', () => {
  it('rejects numbers that come out of nowhere (the muddled 25% of 360 reply)', () => {
    const steps = [
      'Find 10% of 360 by dividing by 10',
      'Find 5% by halving the 10% answer',
      'Add 10% and 5% to get 15%',
      'Find 10% more by adding 36 to 54',
      'The answer is 90',
    ];
    expect(checkWorking(steps, '', q('25% of 360 =', '90'))).toBe('number from nowhere: 15');
  });

  it.each<[string, { question: string; correct: string }, string[], string, string?]>([
    ['a wrong remainder', q('936 ÷ 4 =', '234'), ['9 ÷ 4 = 2 remainder 2', 'So 234'], 'wrong calculation: 9 = 4 × 2 + 2'],
    ['a wrong calculation in words', q('9 × 6 =', '54'), ['9 times 6 = 56', 'So 54'], 'wrong calculation: 9 × 6 = 56'],
    ['a wrong product', q('347 × 26 =', '9,022'), ['347 × 6 = 2,072', '2,072 + 6,950 = 9,022'], 'wrong calculation: 347 × 6 = 2,072'],
    ['a wrong sum in a chain', q('6 + 4 × 5 =', '26'), ['4 × 5 = 20 = 6 + 15', 'So 26'], 'wrong calculation: 20 = 6 + 15'],
    ['a wrong percentage shorthand', q('25% of 360 =', '90'), ['10% = 30', 'So 25% = 90'], 'wrong calculation: 10% = 30'],
    ['the answer only in an early step', q('6 + 4 × 5 =', '26'), ['6 + 20 = 26', 'Always multiply first'], 'last step must give the answer'],
    ['no working at all', q('6 + 4 × 5 =', '26'), ['Do the times first', 'The answer is 26'], 'no working shown'],
    ['a wrong calculation in the tip', q('6 + 4 × 5 =', '26'), ['4 × 5 = 20', '6 + 20 = 26'], 'wrong calculation in tip: 6 + 4 = 11', 'Not 6 + 4 = 11'],
  ])('%s', (_label, req, steps, reason, tip = '') => {
    expect(checkWorking(steps, tip, req)).toBe(reason);
  });
});

describe('helpers', () => {
  it('finds calculations inside sentences and chains', () => {
    expect(findEquations('Multiply by 6, 347 × 6 = 2,082 and 347 × 20 = 6,940.')).toEqual([
      { left: '347 × 6', right: '2,082' },
      { left: '347 × 20', right: '6,940' },
    ]);
    expect(findEquations('So 25% of 360 = 90.')).toEqual([{ left: '25% of 360', right: '90' }]);
    expect(findEquations('No calculation here')).toEqual([]);
  });

  it('reads numbers with thousands commas and decimals, and fractions as parts', () => {
    expect(numbersIn('9,022 and 3.4 and 7/12, then 1, 2')).toEqual(['9022', '3.4', '7', '12', '1', '2']);
  });
});
