import type { Expense } from '../types/ledger.ts';
import { checkedPaise, LedgerError } from '../utils/money.ts';
import { validDay, type Range } from '../utils/dates.ts';

const keywords: Record<string, string> = {
  'Food and dining':
    'food|dining|lunch|dinner|breakfast|tea|coffee|snacks?|pizza|swiggy|zomato|cafe|restaurant|biryani|chai|khana|nashta|meal|burger|canteen',
  Transport:
    'transport|petrol|diesel|fuel|auto|rickshaw|uber|ola|cab|taxi|metro|bus|parking|toll|rapido|commute|cng',
  Shopping: 'shopping|amazon|flipkart|shoes|clothes|shirt|dress|jeans|myntra|electronics|phone|gift',
  Groceries:
    'grocer(?:y|ies)|vegetables?|milk|fruit|rice|sabzi|ration|kirana|doodh|eggs|bread|blinkit|zepto|supermarket',
  Education: 'education|school|tuition|books?|college|course|exam|fees|classes',
  Entertainment: 'entertainment|movies?|cinema|concert|games?|theatre|film',
  Health: 'health|medicines?|doctor|pharmacy|hospital|clinic|dental|gym|medical|dawai',
  'Bills and utilities':
    'bills?|utilities|electricity|water|rent|wifi|internet|recharge|gas|bijli|broadband|maintenance',
  Subscriptions: 'subscriptions?|netflix|spotify|prime|membership|hotstar|youtube',
  Travel: 'travel|flight|hotel|train|trip|airfare|vacation|railway|irctc',
  Other: 'other',
};
export const categories = Object.keys(keywords);
export const keyOf = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export function label(value: string, max = 60) {
  const v = value.trim().replace(/\s+/g, ' ');
  if (!v || v.length > max) throw new LedgerError('Enter a label with 1 to ' + max + ' characters.');
  return v;
}
export function categoryFor(description: string, mappings: Record<string, string> = {}) {
  const key = keyOf(description);
  if (Object.prototype.hasOwnProperty.call(mappings, key)) return mappings[key];
  const matches = categories.filter((c) => new RegExp('\\b(?:' + keywords[c] + ')\\b', 'i').test(key));
  if (matches.includes('Bills and utilities') && /bill|recharge/.test(key)) return 'Bills and utilities';
  if (matches.includes('Subscriptions')) return 'Subscriptions';
  return matches[0] ?? 'Other';
}
export type SpendQuery = Range & {
  account?: 'online' | 'cash';
  term?: string;
  top?: boolean;
  list?: boolean;
};
export function spending(rows: Expense[], q: SpendQuery) {
  if (!validDay(q.start) || !validDay(q.end) || q.start > q.end)
    throw new LedgerError('Check the start and end dates.');
  let cash = 0,
    online = 0;
  const days = new Map<string, number>();
  const groups = new Map<string, { name: string; total: number; count: number }>();
  const term = keyOf(q.term ?? '');
  const items = rows.filter(
    (e) =>
      e.day >= q.start &&
      e.day <= q.end &&
      (!q.account || e.bucket === q.account) &&
      (!term || keyOf(e.description).includes(term) || keyOf(e.category).includes(term)),
  );
  for (const e of items) {
    if (e.bucket === 'cash') cash += e.spent;
    else online += e.spent;
    checkedPaise(cash + online);
    days.set(e.day, (days.get(e.day) ?? 0) + e.spent);
    const g = groups.get(e.category) ?? { name: e.category, total: 0, count: 0 };
    g.total += e.spent;
    g.count++;
    groups.set(e.category, g);
  }
  const byCategory = [...groups.values()].sort((a, b) => b.total - a.total);
  return {
    items,
    days,
    byCategory,
    frequent: [...byCategory].sort((a, b) => b.count - a.count),
    total: cash + online,
    cash,
    online,
  };
}
