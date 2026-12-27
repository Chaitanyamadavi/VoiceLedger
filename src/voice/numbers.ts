import { digits, hasHindiNumber, hindiNumbers } from './hindiNumbers.ts';
import { checkedPaise, LedgerError, parsePaise } from '../utils/money.ts';

const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const scale: Record<string, number> = { thousand: 1000, lakh: 100000, lac: 100000, crore: 10000000 };
const invalid = () => new LedgerError('Please give one exact amount in rupees and paise.');
const word = [...small, ...tens, 'hundred', 'thousand', 'lakhs?', 'lacs?', 'crores?'].join('|');
const numeric = new RegExp('\\b(?:' + word + ')\\b|[+-]?[0-9][0-9,]*(?:[.][0-9]+)?', 'gi');

// Treat written and spoken amounts as the same boundary when extracting a name.
export function maskNumbers(text: string) {
  return text.replace(numeric, '#');
}

function whole(group: string[]): number {
  if (!group.length) throw invalid();
  const hundred = group.indexOf('hundred');
  if (hundred !== -1) {
    if (hundred !== 1 || small.indexOf(group[0]) < 1) throw invalid();
    const rest = group.slice(2);
    if (rest.includes('hundred')) throw invalid();
    const suffix = rest.length ? whole(rest) : 0;
    if (suffix >= 100) throw invalid();
    return small.indexOf(group[0]) * 100 + suffix;
  }
  const [first, last] = group;
  if (group.length === 1 && small.includes(first)) return small.indexOf(first);
  if (
    tens.includes(first) &&
    (group.length === 1 || (group.length === 2 && small.indexOf(last) > 0 && small.indexOf(last) < 10))
  )
    return (tens.indexOf(first) + 2) * 10 + (last ? small.indexOf(last) : 0);
  if (group.length === 1 && /^\d+$/.test(first)) return Number(first);
  throw invalid();
}

function words(tokens: string[]) {
  let current: string[] = [];
  let total = 0,
    prior = Infinity;
  for (const token of tokens) {
    const multiplier = scale[token.replace(/s$/, '')];
    if (!multiplier) {
      current.push(token);
      continue;
    }
    if (multiplier >= prior) throw invalid();
    total += whole(current) * multiplier;
    current = [];
    prior = multiplier;
  }
  return total + (current.length ? whole(current) : 0);
}

// Normalize one isolated number expression. Bare digits are never parsed as floating point.
export function amountIn(text: string): number | undefined {
  text = digits(text)
    .toLowerCase()
    .replace(/रुपये|रुपए|रुपया/g, ' rupees ')
    .replace(/पैसे/g, ' paise ');
  if (hasHindiNumber(text)) text = hindiNumbers(text);
  if (
    /\b(minus|negative|half|quarter|point|million|billion|dozen|percent|double|triple|hundreds|dollars?|usd|euros?|pounds?|cents?)\b|[%/$€£−]|\.\d+\.|(?:^|\D)\.\d|[-+]\s*\d|\d[a-z]|[a-z]\d/i.test(
      text,
    )
  )
    throw invalid();
  const normalized = text.toLowerCase().replace(/([a-z])-([a-z])/g, '$1 $2');
  const matches = [...normalized.matchAll(numeric)];
  if (!matches.length) return;
  const tokens = matches.map((m) => m[0].replace(/,$/, ''));
  const tail = normalized.slice(matches.at(-1)!.index! + matches.at(-1)![0].length);
  const paisa = /^\s*(paise|paisa)\b/.test(tail);
  let fractionAt = -1;
  for (let i = 1; i < matches.length; i++) {
    const prev = matches[i - 1];
    const gap = normalized.slice(prev.index! + prev[0].length, matches[i].index).trim();
    if (paisa && /^(?:rupees?|rs\.?)(?:\s+and)?$/.test(gap)) fractionAt = i;
    else if (gap !== '' && gap !== 'and') throw invalid();
  }
  if (paisa && fractionAt === -1 && tokens.length > 1 && /\d/.test(tokens[0])) throw invalid();
  if (paisa && fractionAt < 0) return checkedPaise(words(tokens));
  const main = fractionAt < 0 ? tokens : tokens.slice(0, fractionAt);
  const extra = fractionAt < 0 ? 0 : words(tokens.slice(fractionAt));
  if (extra >= 100) throw invalid();
  let value: number;
  if (/^[0-9]/.test(main[0])) {
    const input = main[0];
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(input))
      throw invalid();
    if (extra && input.includes('.')) throw invalid();
    value = parsePaise(input.replaceAll(',', ''));
    if (main.length > 1) {
      const multiplier = scale[main[1].replace(/s$/, '')];
      if (!multiplier) throw invalid();
      if (main.length === 2) value = checkedPaise(value * multiplier);
      else {
        if (input.includes('.')) throw invalid();
        value = checkedPaise(words(main) * 100);
      }
    }
  } else value = checkedPaise(words(main) * 100);
  return checkedPaise(value + extra);
}
