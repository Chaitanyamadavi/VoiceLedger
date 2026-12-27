import { calendarDate, localDay, offsetDay, validDay, period } from '../utils/dates.ts';
import { categoryFor, keyOf, type SpendQuery } from '../ledger/spending.ts';
import { maskNumbers } from './numbers.ts';

const hindi: Record<string, string> = {
  ek: 'one',
  do: 'two',
  teen: 'three',
  char: 'four',
  chaar: 'four',
  paanch: 'five',
  panch: 'five',
  chhe: 'six',
  saat: 'seven',
  aath: 'eight',
  nau: 'nine',
  das: 'ten',
  bees: 'twenty',
  pachaas: 'fifty',
  sau: 'hundred',
  hazar: 'thousand',
  hazaar: 'thousand',
};
export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function normalize(s: string) {
  return keyOf(s)
    .replace(/’/g, "'")
    .replace(/[.!?]+$/, '')
    .replace(/[,!.](?!\d)/g, ' ')
    .replace(/\b(?:rs|inr)\.?\s*(?=\d)/g, '₹')
    .replace(/(\d)(rupees?|rs|inr)\b/g, '$1 rupees')
    .replace(/\b(?:rupaye|rupay|rupaiya|rupayeh|rupe|rupya|bucks)\b/g, 'rupees')
    .replace(
      /\b(?:ek|do(?= (?:sau|haza+r|din|rupees|log))|teen|chaar|char|paa?nch|chhe|saat|aath|nau|das|bees|pachaas|sau|haza+r)\b/g,
      (x) => hindi[x] ?? x,
    )
    .replace(/\b(personal|others|money|total|breakdown|people) card\b/g, '$1 section')
    .replace(
      /\b(?:google pay|gpay|paytm|phone ?pe|debit card|net banking|bank account|bank|upi|card(?! (?:up|down|first|last))|digital)\b/g,
      'online',
    )
    .replace(/\b(?:wallet|purse|in hand|pocket|nakad)\b/g, 'cash')
    .replace(
      /\b(?:please|kindly|just|um|uh|hey voiceledger|can you|could you|would you|for me please)\b/g,
      ' ',
    )
    .replace(
      /\b(?:i have|i've)\s+(?=spent|borrowed|received|paid|lent|returned|earned|repaid|transferred)/,
      'i ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

const weekdays = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const dayWords =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen'.split(' ');
const month =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const num = '\\d{1,2}(?:st|nd|rd|th)?';
const dates = new RegExp(
  '\\b(?:day before yesterday|yesterday|today|aaj|kal|parso|tomorrow|(?:last |this |next )?(?:' +
    weekdays.join('|') +
    ')|(?:\\d+|' +
    dayWords.join('|') +
    ') (?:days? ago|din pehle)|\\d{4}-\\d\\d-\\d\\d|\\d{1,2}[-/]\\d{1,2}(?:[-/]\\d+)?|(?:' +
    num +
    ' (?:of )?' +
    month +
    '|' +
    month +
    ' ' +
    num +
    ")(?: \\d{4})?)\\b(?:'s)?",
  'g',
);

function resolveDay(raw: string, today: string, past: boolean) {
  const s = raw.replace(/'s$/, '');
  if (validDay(s)) return s;
  if (['today', 'aaj'].includes(s)) return today;
  if (s === 'yesterday' || (s === 'kal' && past)) return offsetDay(today, -1);
  if (s === 'day before yesterday' || (s === 'parso' && past)) return offsetDay(today, -2);
  if (s.startsWith('last ')) {
    const diff = (calendarDate(today).getDay() - weekdays.indexOf(s.slice(5)) + 7) % 7;
    return offsetDay(today, -(diff || 7));
  }
  if (/ago|pehle/.test(s)) {
    const first = s.split(' ')[0],
      n = Number(first) || dayWords.indexOf(first);
    if (n > 0 && n < 36600) return offsetDay(today, -n);
  }
  const name = s.match(new RegExp(month))?.[0];
  if (name) {
    const md =
      String(months.indexOf(name.slice(0, 3)) + 1).padStart(2, '0') +
      '-' +
      s.match(/\d+/)![0].padStart(2, '0');
    const year =
      s.match(/\d{4}/)?.[0] ?? String(Number(today.slice(0, 4)) - (today.slice(5) < md ? 1 : 0));
    return year + '-' + md;
  }
}
export function extractDay(input: string, today = localDay()) {
  const matches = input.match(dates) ?? [];
  const text = keyOf(input.replace(dates, ' '));
  const day = matches.length
    ? resolveDay(matches[0]!, today, /\b(spent|paid|kiya|kiye|hua|mila|diya|tha)\b/.test(input))
    : today;
  return {
    day: day ?? '',
    text,
    explicit: !!matches.length,
    ambiguous:
      matches.length > 1 ||
      !day ||
      !validDay(day) ||
      day > today ||
      /\b(earlier|tomorrow|ago|recently|someday)\b/.test(text),
  };
}

export function method(text: string) {
  const cash = /\bcash\b/.test(text),
    online = /\bonline\b/.test(text);
  return cash && online ? 'both' : cash ? 'cash' : online ? 'online' : undefined;
}
export const expenseWords =
  /\b(?:spent|spend|spending|paid|pay|expense|deduct(?:ed)?|subtract(?:ed)?|remove(?:d)?|kharch(?:a)?|kharche|bought|purchased|cost me|debit(?:ed)?)\b/g;
export function purpose(text: string) {
  const value = keyOf(
    maskNumbers(text)
      .replace(expenseWords, ' ')
      .replace(/#-#/g, ' ')
      .replace(/[#₹]/g, ' ')
      .replace(
        /\b(?:i|my|a|an|the|me|was|payment|personal|own|from|through|by|via|with|using|of|out|to|on|at|for|as|in|and|cash|online|account|balance|money|rupees?|rs|inr|paise|paisa|only|record|log|make|entry|maine|mere|mera|se|mein|me|par|pe|ke|liye|ka|ki|ko|kiya|kiye|hua|hai|karo|kare|kar|diya|it|that|this|remaining|amount|all)\b/g,
        ' ',
      ),
  );
  return title(value === 'fuel' ? 'petrol' : value || 'expense');
}
export function spendingQuery(
  text: string,
  day: string,
  explicit: boolean,
  today: string,
): SpendQuery | undefined {
  if (
    !/\b(spend|spent|spending|expenses?|kharch[a]?|kharche)\b/.test(text) ||
    !/\b(how|show|list|what|tell|check|display|total|kitna|dikhao|summary|report|most)\b/.test(text)
  )
    return;
  const range = text.match(/\b(?:(?:this|last) (?:week|month|year)|all)\b/)?.[0];
  const top = /\b(most|highest|biggest|top)\b/.test(text);
  const list = /\b(show|list|display|dikhao)\b/.test(text);
  const term = keyOf(
    text
      .replace(range ?? '', ' ')
      .replace(expenseWords, ' ')
      .replace(
        /\b(how|much|did|i|have|my|on|for|the|show|all|list|me|what|was|were|is|are|do|total|expenses|most|money|this|in|by|online|cash|from|of|to|with|account|tell|check|display|kitna|dikhao|summary|report|highest|biggest|top|category)\b/g,
        ' ',
      ),
  );
  const account = method(text);
  return {
    ...(explicit ? { start: day, end: day } : period(range ?? 'all', today)),
    account: account === 'both' ? undefined : account,
    term: term || undefined,
    top,
    list,
  };
}
export function classify(description: string, mappings: Record<string, string>) {
  return { description, category: categoryFor(description, mappings) };
}
