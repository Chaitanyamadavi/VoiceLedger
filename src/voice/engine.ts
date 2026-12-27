import type { Snapshot } from '../types/ledger.ts';
import type { Intent, Session } from './intent.ts';
import {
  classify,
  expenseWords,
  extractDay,
  method,
  purpose,
  spendingQuery,
  title,
} from './entities.ts';
import { amountIn, maskNumbers } from './numbers.ts';
import { splitIntent } from './splits.ts';
import { decimalInput } from '../utils/money.ts';
import { localDay } from '../utils/dates.ts';

type Resolve = (text: string, ctx: Session, data: Snapshot) => Intent;
const actions = [
  ['transfer', /\b(transfer(?:red)?|mov(?:e|ed)|shift)\b/],
  ['assign', /\b(assign|allocate|allocate[d]|belongs? to|owned by|owns|holding for|is for)\b/],
  ['lend', /\b(lend|lent|loaned|udhaar diya)\b/],
  ['borrow', /\b(borrow|borrowed|udhaar liya)\b/],
  ['repay', /\b(repay|repaid|paid back|pay back)\b/],
  ['collect', /\b(collect|collected|recovered)\b/],
  [
    'set',
    /\b(set|adjust|update|reset|change|make|have|hold|currently holding|(?:cash|online|balance) is(?! owned| for)|cash has|online has)\b/,
  ],
  [
    'income',
    /\b(add|got|earn(?:ed)?|receiv(?:e|ed)|deposit(?:ed)?|income|credit(?:ed)?|salary|mila|mile|aaye|jodo)\b/,
  ],
] as const;

// Extract independently of position. The resolver handles ledger-dependent cases
// such as who owns a receipt or whether a return reduces a debt.
export function recognize(
  original: string,
  ctx: Session,
  data: Snapshot,
  resolve: Resolve,
  today = localDay(),
): Intent {
  const ask = (
    message: string,
    field?: NonNullable<Session['followUp']>['field'],
    source = original,
  ): Intent => ({ type: 'ask', message, followUp: field ? { field, original: source } : undefined });
  if (
    !original ||
    original.length > 350 ||
    /\b(not|no|never|don't|dont|didn't|didnt|without|maybe|approximately|about|around|or|instead|except|minus|if|unless|roughly|almost|cancel|might|should|would|nahi|mat)\b/.test(
      original,
    )
  )
    return ask('Please give one definite command with an exact amount.');
  const page = original.match(
    /^(?:(?:show|open|go to|take me to) (?:my |the )?)?(calendar|analytics|splits)(?: screen)?$/,
  )?.[1];
  if (page)
    return {
      type: 'navigate',
      path: page === 'calendar' ? '/calendar' : page === 'analytics' ? '/analytics' : '/splits',
    };
  if (/\b(who owes me|everyone who owes|who do i owe|outstanding debts)\b/.test(original))
    return { type: 'owed', payable: original.includes('do i owe') };
  const { text, day, explicit, ambiguous } = extractDay(original, today);
  if (ambiguous)
    return ask('Which date? Say yesterday or a specific date like 24 December.', 'date', text);
  const query = spendingQuery(text, day, explicit, today);
  if (query) {
    if ((explicit && /\b(this|last) (week|month|year)\b/.test(text)) || text.includes('last year'))
      return ask('Which one date or period do you mean?');
    return { type: 'spending', query };
  }
  if (/\b(this|last|next) (week|month|year)|\b(tomorrow|later|future)\b/.test(text))
    return ask(
      'Which day was this?',
      'date',
      text.replace(/\b(this|last|next) (week|month|year)\b/, ''),
    );
  if (
    /\b(?:will|might|could|may have|want to|planning to|would|can i|shall|should|estimate|approximately|possibly|suppose)\b/.test(
      text,
    )
  )
    return ask('Was this already paid? Give one completed transaction.');
  if (
    /\b(?:split|divide)\b/.test(text) &&
    /\b(?:and|then) (?:add|transfer|deduct|lend|borrow|spent|expense|assign)\b/.test(text)
  )
    return ask('Please enter one action at a time.');
  const split = splitIntent(text, ctx, data, day, original);
  if (split) return split;
  if (
    /^(?:edit|change|rename|categorize|categorise|classify|set)\b.*\b(?:last|latest|previous) expense\b/.test(
      text,
    )
  ) {
    const row = data.expenses.reduce<(typeof data.expenses)[number] | undefined>(
      (best, e) => (!best || e.id > best.id ? e : best),
      undefined,
    );
    const v = text.match(/\b(?:as|to) (.+)$/)?.[1];
    if (!row || !v)
      return ask('Choose an expense on Calendar or say “categorize last expense as Travel”.');
    const labels = /categori|category|classify/.test(text)
      ? { description: row.description, category: title(v), remember: true }
      : classify(title(v), data.mappings);
    return {
      type: 'mutation',
      command: {
        kind: 'expense',
        editId: row.id,
        amount: row.amount,
        account: row.bucket,
        day: row.day,
        owner: null,
        ...labels,
      },
    };
  }
  function finish(result: Intent): Intent {
    if (result.type === 'mutation') {
      const c = result.command;
      c.day = day;
      if (c.kind === 'expense' && c.owner === null && !c.description)
        Object.assign(c, classify(title(c.note || 'expense'), data.mappings));
    }
    if (result.type === 'ask' && result.followUp && explicit) result.followUp.original += ' ' + day;
    return result;
  }
  if (
    /\bqr\b/.test(text) ||
    /^(undo|how|show|what|tell|check|open|go|balance|hide|unhide|bring|place|take me|navigate)\b/.test(
      text,
    ) ||
    /\b(card|dashboard|top|bottom)\b/.test(text)
  )
    return finish(resolve(text, ctx, data));
  if (
    /\b(?:and|then|also)\s+(?:i |add|spent|transfer|set|paid|borrow|give|lend|assign|returned|split|move|received|repay|another|take|deduct|remove)\b/.test(
      text,
    )
  )
    return ask('Give one transaction at a time.');
  if (
    /^(.+?) (?:sent|paid|gave|transferred) me\b|^(?:i )?(?:owe|return|returned)\b|\bowes me\b|\b(?:of that|of it|remaining|that|rest of|to hold|as repayment|as income)\b/.test(
      text,
    )
  )
    return finish(resolve(text, ctx, data));
  const matches = actions.filter(([, pattern]) => pattern.test(text));
  const action = matches[0]?.[0];
  const expense = !!text.match(expenseWords);
  const account = method(text);
  if (matches.length > 1) return ask('Is that an existing balance or a new transaction?');
  if (expense && action && !['repay', 'collect'].includes(action))
    return ask('Do you want to record an expense or a different transaction?');
  if (action === 'transfer') {
    const sources = text.match(/\b(?:cash|online)\b/g);
    if (sources?.length !== 2 || sources[0] === sources[1])
      return ask(
        'Which direction, cash to online or online to cash?',
        'direction',
        text.replace(/\b(from|cash|online|to|my)\b/g, ' '),
      );
    if (/\b(?:to (?:my )?(?:cash|online))\b.*\bfrom (?:my )?(?:cash|online)\b/.test(text)) {
      const source = sources[1];
      const value = amountIn(text);
      if (value === undefined) return ask('How many rupees?', 'amount');
      if (!/\b(?:his|her|their|them|for)\b|'s/.test(text))
        return finish(
          resolve(
            'transfer ' + decimalInput(value) + ' from ' + source + ' to ' + sources[0],
            ctx,
            data,
          ),
        );
    }
    const body = text.replace(/\b(transfer(?:red)?|mov(?:e|ed)|shift)\b/, '');
    return finish(resolve('transfer ' + body, ctx, data));
  }
  if (account === 'both')
    return ask(
      'Which account, cash or online?',
      'account',
      original.replace(/\b(?:cash|online|and)\b/g, ' '),
    );
  if (expense && !action) {
    const amount = amountIn(text);
    if (!amount) return ask('How many rupees?', amount === undefined ? 'amount' : undefined);
    if (!account) return ask('Which account, cash or online?', 'account');
    const description = purpose(text);
    if (
      /\b(loan|debt|owe|their|him|his|someone|somebody|joint|our|her|them|repayment|back|belongs)\b|'s\b|\b(?:to|from) (?!my |cash\b|online\b|personal\b|the bank\b)[a-z]/.test(
        text,
      ) ||
      /\bpaid (?!cash\b|online\b|via\b|for\b|with\b|in\b|by\b|through\b|using\b|rupees?\b)[a-z]/.test(
        maskNumbers(text),
      ) ||
      data.people.some((p) => p.id !== 1 && p.name.toLowerCase() === description.toLowerCase())
    )
      return ask('Is this personal spending, a loan payment or someone else’s money?');
    if (description === 'Expense' && /\b(?:for|on)\s*$/.test(text))
      return ask('What was the expense for?', 'description');
    return {
      type: 'mutation',
      command: {
        kind: 'expense',
        owner: null,
        amount,
        account,
        day,
        ...classify(description, data.mappings),
        note: description === 'Expense' ? undefined : description.toLowerCase(),
      },
    };
  }
  if (!action) return finish(resolve(text, ctx, data));
  if (
    action === 'set' &&
    /\b(another|extra|more|less|added|reduced|due|to pay|left to|increase|decrease)\b/.test(text)
  )
    return ask('Is that your current balance or new money?');
  if (
    action === 'income' &&
    /\bfrom\b/.test(text) &&
    !/\bfrom (my )?(cash|online|salary|work)\b/.test(text)
  )
    return finish(resolve('received ' + text.replace(matches[0][1], ''), ctx, data));
  if (action === 'income' || action === 'set') {
    if (
      /'s\b|\b(his|her|their|him|them|for someone|for somebody|debt|loan|for [a-z]+|to (?!my |online|cash|the |personal |rupees? )(?!(?:#|₹))[a-z])/.test(
        maskNumbers(text).replace(/\bto (?:#|₹)/g, ''),
      )
    )
      return ask('Who owns this money? State the owner and action.');
    const amount = amountIn(text);
    if (amount === undefined) return ask('How many rupees?', 'amount');
    if (!account) return ask('Which account, cash or online?', 'account');
    const scope = text.match(/\b(personal|my own|mine|including others|total held)\b/)?.[0] ?? '';
    return finish(
      resolve(
        (action === 'set' ? 'set ' : 'add ') + decimalInput(amount) + ' ' + account + ' ' + scope,
        ctx,
        data,
      ),
    );
  }
  if (/\band\b/.test(maskNumbers(text).replace(/# and #/g, ''))) return ask('Which one person?');
  const rest = maskNumbers(text.replace(matches[0][1], ' '))
    .replace(/[#₹]/g, ' ')
    .replace(
      /\b(my|personal|this|is|cash|online|money|me|i|rupees?|rs|paise|paisa|and|from|to|of|in|by|via|using|with|for|the|account|ko|se|karo|mein|as|loan|a|back|through)\b/g,
      ' ',
    );
  const person = rest.trim().replace(/\s+/g, ' ');
  const amount = amountIn(text);
  if (amount === undefined) return ask('How many rupees?', 'amount');
  if (!person) return ask('Who is the other person?', 'name');
  if (!account) return ask('Which account, cash or online?', 'account');
  return finish(
    resolve(action + ' ' + decimalInput(amount) + ' to ' + person + ' ' + account, ctx, data),
  );
}
