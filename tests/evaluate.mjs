import { readFileSync } from 'node:fs';
import { parseIntent } from '../src/voice/intent.ts';
import { correct } from '../src/voice/corrections.ts';
import { empty } from '../src/ledger/rules.ts';

const today = '2026-12-26';
const snapshot = {
  revision: 5,
  people: [
    { ...empty, id: 1, name: 'You', cash: 500000, online: 700000 },
    { ...empty, id: 2, name: 'Rahul', receivable: 100000 },
  ],
  expenses: [],
  mappings: {},
  bills: [{ participants: [{ id: 1, name: 'Rahul', amount: 30000, due: 30000 }] }],
};
const context = { revision: 5, person: 'Rahul', remaining: 100000, account: 'online' };
const pending = {
  kind: 'expense',
  amount: 20000,
  account: 'online',
  day: today,
  owner: null,
  description: 'Petrol',
  category: 'Transport',
};
const fields = [
  'text',
  'intent',
  'amount',
  'method',
  'description',
  'date',
  'person',
  'count',
  'term',
  'clarify',
  'category',
  'context',
  'top',
];
function evaluate(row) {
  const [text] = row;
  const result =
    row[11] === 'correct'
      ? { type: 'mutation', command: correct(text, pending, snapshot, today) }
      : parseIntent(text, context, snapshot, today);
  const { command: c, query: q } = result;
  const actual = {
    intent: c?.participants ? 'bill' : c?.settlement ? 'receipt' : (c?.kind ?? result.type),
    amount: c?.amount ?? result.amount,
    method: c?.account ?? q?.account,
    description: c?.description,
    date: c?.day ?? q?.start,
    person: result.person ?? result.owner ?? c?.person,
    count: c?.participants ? c.participants.length + 1 : result.count,
    term: q?.term,
    clarify: result.followUp?.field,
    category: c?.category,
    top: q?.top,
  };
  const error = fields.filter(
    (key, i) => i && key !== 'context' && row[i] != null && row[i] !== actual[key],
  );
  if (c && 'owner' in c && c.owner !== null) error.push('owner');
  if (c?.kind === 'assign' && c.to !== row[6]) error.push('destination');
  if (result.type === 'ask' && !result.message) error.push('message');
  return { actual, error };
}

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ['golden', 'held-out']) {
  const rows = JSON.parse(readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url)));
  const scores = {};
  const measure = (key, ok) => {
    const pair = (scores[key] ??= [0, 0]);
    pair[1]++;
    if (ok) pair[0]++;
  };
  for (const row of rows) {
    const { actual, error } = evaluate(row);
    for (const key of ['intent', 'amount', 'method', 'description', 'date', 'person', 'category']) {
      if (row[fields.indexOf(key)] != null) measure(key, !error.includes(key));
    }
    if (row[1] === 'ask') measure('clarification', !error.length);
    measure('complete', !error.length);
    if (error.length) console.log(row[0], error.map((k) => k + '=' + String(actual[k])).join(' '));
  }
  console.log(
    name,
    Object.entries(scores)
      .map(([k, [pass, n]]) => k + ' ' + pass + '/' + n + ' (' + ((100 * pass) / n).toFixed(1) + '%)')
      .join(', '),
  );
}
