import { correctionInput } from './language.ts';
import type { Command, Snapshot } from '../types/ledger.ts';
import { extractDay, normalize, method, classify, title } from './entities.ts';
import { amountIn } from './numbers.ts';
import { label } from '../ledger/spending.ts';
import { cleanName } from '../ledger/rules.ts';
import { allocation } from '../repositories/expenses.ts';
import { LedgerError } from '../utils/money.ts';

export function correct(input: string, c: Command, data: Snapshot, today?: string): Command | undefined {
  const raw = correctionInput(input)
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:actually[ ,]+|no[ ,]+|please )+/i, '');
  const text = normalize(raw);
  if (/\b(not|never|don't|dont|maybe|about|or|if|minus|except|cancel)\b/.test(text)) return;
  const fields = raw.match(
    /^(?:set |change |update |edit )?(?:the )?(description|category|owner|person|participants|names|date|account|method|payment method|amount|intent|type)(?: to| is)? (.+)$/i,
  );
  const key = fields?.[1].toLowerCase();
  const value =
    fields?.[2] ??
    raw.replace(
      /^(?:make (?:it|that)|change (?:it|that) to|use|it was|instead use|categorize (?:it )?as|for) /i,
      '',
    );
  const v = normalize(value);
  if (c.kind === 'expense' && (key === 'category' || /^categorize /.test(text)))
    return { ...c, category: label(title(value)), remember: true };
  if (c.kind === 'expense' && (key === 'description' || /^for /.test(text)))
    return {
      ...c,
      ...classify(label(title(value), 200), data.mappings),
      note: undefined,
      remember: false,
    };
  if ((key === 'names' || key === 'participants') && c.participants) {
    const participants = value
      .split(/\s*(?:,|\band\b)\s*/i)
      .filter(Boolean)
      .map((n) => cleanName(title(n)));
    if (participants.length !== c.participants.length)
      throw new LedgerError(
        'Give ' + c.participants.length + ' names, separated by commas, excluding yourself.',
      );
    allocation(c.amount, participants);
    return { ...c, participants };
  }
  if (!c.editId && !c.settlement && !c.participants) {
    if (key === 'owner' && 'owner' in c)
      return { ...c, owner: /^(mine|me|personal|myself|you)$/.test(v) ? null : cleanName(title(value)) };
    if (key === 'person' && 'person' in c) return { ...c, person: cleanName(title(value)) };
    if (key === 'person' && c.kind === 'assign') return { ...c, to: cleanName(title(value)) };
    if (
      (key === 'intent' || key === 'type') &&
      'owner' in c &&
      c.kind !== 'assign' &&
      /^(income|expense|set|transfer)$/.test(v)
    ) {
      const kind = v as 'expense' | 'income' | 'set' | 'transfer';
      return {
        kind,
        amount: c.amount,
        account: c.account,
        owner: c.owner,
        day: c.day,
        ...(kind === 'expense' ? classify('Expense', data.mappings) : {}),
      };
    }
  }
  const date = extractDay(v, today);
  if (date.explicit && !date.ambiguous && !date.text) return { ...c, day: date.day };
  const account = method(v);
  if (
    account &&
    account !== 'both' &&
    'account' in c &&
    /^(?:(?:from|in|my|via|by) )*(?:cash|online)(?: instead)?$/.test(v)
  )
    return { ...c, account };
  if (
    (!key || key === 'amount') &&
    (key === 'amount' || /^(?:make (?:it|that)|change (?:it|that) to|₹?\d)/.test(text)) &&
    !date.explicit &&
    !account &&
    !/\b(spent|add|paid|transfer|set|for|from|to)\b/.test(v)
  ) {
    const amount = amountIn(v);
    if (amount !== undefined && (amount > 0 || c.kind === 'set')) {
      if (c.participants) allocation(amount, c.participants);
      return { ...c, amount };
    }
  }
}
