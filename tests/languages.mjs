import { readFileSync } from 'node:fs';
import { parseIntent } from '../src/voice/intent.ts';
import { empty } from '../src/ledger/rules.ts';
const snapshot = {
  revision: 3,
  people: [
    { ...empty, id: 1, name: 'You', cash: 540000, online: 899100 },
    { ...empty, id: 2, name: 'Rahul', receivable: 50000 },
  ],
  expenses: [],
  bills: [],
  mappings: {},
};
const context = { revision: 3, person: 'Rahul', account: 'online', remaining: 899100 };
export const read = (suite) =>
  JSON.parse(readFileSync(new URL('./fixtures/' + suite + '.json', import.meta.url)));
export function evaluate(text, expected) {
  const r = parseIntent(text, context, snapshot, '2026-12-26');
  const c = r.command;
  const actual = {
    intent: c?.kind ?? r.type,
    amount: c?.amount ?? r.amount,
    method: c?.account ?? r.query?.account,
    description: c?.description,
    date: c?.day ?? r.query?.start,
    person: r.person ?? c?.person ?? r.owner,
    count: r.count,
    term: r.query?.term,
    clarify: r.followUp?.field,
    path: r.path,
  };
  const errors = Object.keys(expected).filter((key) => expected[key] !== actual[key]);
  if (c && 'owner' in c && c.owner !== null) errors.push('owner');
  if (c?.kind === 'assign' && c.to !== expected.person) errors.push('destination');
  if ((expected.intent === 'ask' && !r.message) || (!expected.person && actual.person))
    errors.push('unexpected');
  if (r.query?.term && !expected.term) errors.push('term');
  return errors;
}
