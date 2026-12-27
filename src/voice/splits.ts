import type { Snapshot } from '../types/ledger.ts';
import type { Intent, Session } from './intent.ts';
import { amountIn } from './numbers.ts';
import { classify, method, purpose, title } from './entities.ts';
import { keyOf } from '../ledger/spending.ts';

export function splitIntent(
  text: string,
  ctx: Session,
  data: Snapshot,
  day: string,
  original: string,
): Intent | undefined {
  const ask = (message: string, field?: NonNullable<Session['followUp']>['field']): Intent => ({
    type: 'ask',
    message,
    followUp: field ? { original, field } : undefined,
  });
  const qr = /\bqr\b/.test(text);
  const payment =
    /\b(share|split)\b/.test(text) &&
    /\b(settled|settle|returned|paid back|received|repaid|paid his|paid her|paid their)\b/.test(text);
  if (qr || payment) {
    const raw =
      text
        .match(/(?:^|for |from |mark |generate |make |show |settle |create )([\p{L} -]+?)'s\b/u)?.[1]
        ?.replace(/^.*\b(?:for|from|mark|generate|make|show|settle|create) /, '') ??
      text.match(/^([\p{L} -]+?) (?:returned|paid|repaid)\b/u)?.[1] ??
      text.match(/\b(?:for|from) ([\p{L}]+)(?: online| cash)?$/u)?.[1];
    const name =
      raw && !/^(his|her|their|him|them|my|a|the)$/.test(raw)
        ? raw
        : /\b(his|her|their|him|them)\b/.test(text)
          ? ctx.person
          : undefined;
    if (payment && /\b(?:my share|i returned|i repaid|i settled)\b/.test(text))
      return ask('Did someone pay you? Name the participant who paid you.');
    if (!name)
      return payment ? ask('Whose share did you receive? Say the name and account.') : undefined;
    const all = data.bills.flatMap((b) => b.participants).filter((m) => keyOf(m.name) === keyOf(name));
    const due = all.filter((m) => m.due > 0);
    if (!all.length && !payment && ctx.split && /\bshare\b/.test(text) && !/\bremaining\b/.test(text))
      return;
    if (due.length !== 1)
      return ask(
        due.length
          ? 'Several bills match. Choose the bill in Splits.'
          : 'No outstanding share for ' + title(name) + '. Check Splits.',
      );
    const member = due[0];
    const amount = amountIn(text) ?? member.due;
    if (!amount || amount > member.due || (qr && amount !== member.due))
      return ask('Check the remaining amount in Splits.');
    if (qr) return { type: 'qr', person: member.name, amount, participant: member.id };
    const account = method(text);
    if (!account || account === 'both')
      return ask('Where did you receive it, cash or online?', account ? undefined : 'account');
    return {
      type: 'mutation',
      person: member.name,
      command: {
        kind: 'income',
        amount,
        account,
        owner: null,
        day,
        settlement: member.id,
        description: 'Split payment from ' + member.name,
      },
    };
  }
  if (!/\b(split|divide|baant|baato)\b/.test(text)) return;
  if (/^(?:open |show |go to )?split bill$/.test(text)) return;
  if (/\b(excluding|exclude|plus|also|without|unequal|extra)\b/.test(text))
    return ask('Give the total number of people including you.');
  const paid = /\b(paid|spent|record|save|pay|kharch)\b/.test(text);
  const base = text
    .replace(/(?:including|counting) (?:me|myself)|\bequally\b|\bevenly\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const named = base.match(/(?:split|divide)(?: it)? with ([\p{L} ,'-]+?)(?: cash| online|$)/u);
  const countMatch = base.match(/\b(\d+|[a-z]+(?: [a-z]+)?) (?:people|persons|friends|ways?|log)\b/);
  const part = base.match(
    /\b(?:between|among|by|into|for) ((?:\d+|[a-z -]+?)(?: people| persons| friends| ways?)?)(?= cash| online|$)/,
  );
  const countText = countMatch?.[0] ?? part?.[1];
  const matched = named?.[0] ?? countText ?? '';
  const index = base.lastIndexOf(matched);
  const bill = (base.slice(0, index) + ' ' + base.slice(index + matched.length)).replace(
    /\b(split|divide|between|among|by|into|baant|baato|people|persons|including|myself|equally|save)\b/g,
    ' ',
  );
  const amount = amountIn(bill);
  if (!amount) return ask('What is the bill total?', amount === undefined ? 'amount' : undefined);
  const names = named?.[1]
    .split(/\s+(?:and|aur)\s+|,/)
    .map((n) => title(n.trim()))
    .filter((n) => n && n !== 'Me');
  const count = names ? names.length + 1 : countText ? (amountIn(countText) ?? 0) / 100 : 0;
  if (!count) return ask('How many people including you?', 'count');
  if (!Number.isInteger(count) || count < 2 || count > 100 || count > amount)
    return ask('Use 2 to 100 people and at least one paisa each.');
  if (!paid && !names) return { type: 'split', amount, count };
  const account = method(text);
  if (!account || account === 'both')
    return ask(
      'You paid the full bill. Which account, cash or online?',
      account ? undefined : 'account',
    );
  const description = purpose(bill);
  return {
    type: 'mutation',
    command: {
      kind: 'expense',
      account,
      amount,
      owner: null,
      day,
      ...classify(description === 'Expense' ? 'Shared bill' : description, data.mappings),
      participants: names ?? Array.from({ length: count - 1 }, (_, i) => 'Guest ' + (i + 1)),
    },
  };
}
