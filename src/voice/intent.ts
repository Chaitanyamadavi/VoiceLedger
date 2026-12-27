import { deletionIntent, type DeletionIntent } from './deletions.ts';
import { commonInput } from './language.ts';
import { recognize } from './engine.ts';
import { normalize } from './entities.ts';
import type { SpendQuery } from '../ledger/spending.ts';
import { localDay } from '../utils/dates.ts';
import { allocation } from '../repositories/expenses.ts';
import type { Account, Command, Snapshot } from '../types/ledger.ts';
import { cleanName, findOwner, summarize, UNNAMED } from '../ledger/rules.ts';
import { cardLabels, type Card, type LayoutChange } from '../ledger/dashboard.ts';
import { LedgerError, rupees } from '../utils/money.ts';
import { amountIn, maskNumbers } from './numbers.ts';

export type Session = {
  account?: Account;
  person?: string;
  remaining?: number;
  revision?: number;
  split?: { standard: number; extra: number; count: number };
  followUp?: {
    original: string;
    field:
      | 'account'
      | 'amount'
      | 'name'
      | 'ownership'
      | 'return'
      | 'count'
      | 'scope'
      | 'date'
      | 'description'
      | 'direction';
  };
};
export type Intent =
  | DeletionIntent
  | { type: 'mutation'; command: Command; person?: string }
  | { type: 'undo' }
  | {
      type: 'navigate';
      path:
        | '/'
        | '/people'
        | '/history'
        | '/settings'
        | '/split'
        | '/upi'
        | '/calendar'
        | '/analytics'
        | '/splits';
    }
  | { type: 'balance'; owner: string | null }
  | { type: 'split'; amount: number; count: number }
  | { type: 'qr'; amount: number; person?: string; participant?: number }
  | { type: 'spending'; query: SpendQuery }
  | { type: 'owed'; payable: boolean }
  | { type: 'layout'; change: LayoutChange }
  | { type: 'ask'; message: string; followUp?: Session['followUp'] };

function ask(
  message: string,
  original?: string,
  field?: NonNullable<Session['followUp']>['field'],
): Intent {
  return { type: 'ask', message, followUp: original && field ? { original, field } : undefined };
}

function personName(raw: string | undefined, session: Session, data: Snapshot) {
  if (!raw) return;
  const value = raw
    .replace(
      /\s+(?:in|by|using|via|online|cash|from|to|on|through|out of|for|of|with|bank|upi|and|please|money|balance|as|rupees?)\b.*$/,
      '',
    )
    .replace(/['’]s$/, '')
    .trim();
  if (/^(him|her|them|his|their|he|she)$/.test(value)) return session.person;
  if (/^(somebody|someone) else$/.test(value)) return UNNAMED;
  if (
    !value ||
    /^(my|me|i|mine|you|myself|cash|online|my bank|my account|bank|upi|that|purse|wallet|the|a|an)$/.test(
      value,
    )
  )
    return;
  if (!/^[\p{L}][\p{L}\p{M} '-]*$/u.test(value)) return;
  return (
    findOwner(data.people, value)?.name ??
    cleanName(value.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()))
  );
}

function layoutIntent(text: string): Intent | undefined {
  const action = /\bhide\b/.test(text)
    ? 'hide'
    : /\b(first|top)\b/.test(text)
      ? 'first'
      : /\b(last|bottom)\b/.test(text)
        ? 'last'
        : /\bup\b/.test(text)
          ? 'up'
          : /\bdown\b/.test(text)
            ? 'down'
            : /\b(show|unhide)\b/.test(text)
              ? 'show'
              : undefined;
  if (!action || !/^(?:move|put|hide|show|unhide|bring|place)\b/.test(text)) return;
  const card: Card | undefined = /\b(others?|entrusted)\b/.test(text)
    ? 'others'
    : /\b(personal|my money|my funds)\b/.test(text)
      ? 'personal'
      : /\b(total|holdings)\b/.test(text)
        ? 'total'
        : /\b(breakdown|by person|people (?:card|section)|person wise)\b/.test(text)
          ? 'people'
          : undefined;
  if (!card || (action === 'show' && !/card|dashboard|section/.test(text))) return;
  if (action === 'hide' && card === 'personal')
    return ask(
      cardLabels.personal + ' always shows cash and online separately. You can move it or mask amounts.',
    );
  return { type: 'layout', change: { action, card } };
}

function parse(text: string, ctx: Session, data: Snapshot): Intent {
  if (
    !text ||
    text.length > 260 ||
    /\b(not|never|don't|dont|didn't|didnt|without|maybe|approximately|about|around|or|instead|except|minus|yesterday|tomorrow|if|unless|roughly|almost|cancel)\b/.test(
      text,
    )
  )
    return ask('Please say one definite command with an exact amount.');
  if (/^undo(?: my| the)?(?: last)?(?: transaction| entry| action| payment)?$/.test(text))
    return { type: 'undo' };
  const layout = layoutIntent(text);
  if (layout) return layout;
  const page = text.match(
    /^(?:(?:go to|open|take me to|show(?: me)?|navigate to|go) (?:the |my )?)?(home|dashboard|people|history|transactions?|transaction history|settings|split bill|upi qr)(?: screen| page)?$/,
  )?.[1];
  if (page)
    return {
      type: 'navigate',
      path:
        page === 'people'
          ? '/people'
          : page === 'settings'
            ? '/settings'
            : page === 'split bill'
              ? '/split'
              : page === 'upi qr'
                ? '/upi'
                : /history|transaction/.test(page)
                  ? '/history'
                  : '/',
    };
  if (/\b(qr|qr code)\b/.test(text)) {
    const amount = amountIn(text);
    if (amount !== undefined && amount > 0 && !/share/.test(text)) {
      const name = maskNumbers(text)
        .replace(
          /\b(online|qr|code|generate|request|make|create|payment|a|an|for|rupees?|paise|paisa|and|of|to|rs)\b|[#₹]/g,
          ' ',
        )
        .trim();
      return { type: 'qr', amount, person: personName(name, ctx, data) };
    }
    if (!/share/.test(text)) return ask('What amount should the QR request?', text, 'amount');
    if (!ctx.split) return ask('Split a bill first, or give the exact QR amount.');
    if (ctx.split.extra || amount !== undefined)
      return ask('Shares differ or the amount is ambiguous. Say “QR for” and the exact amount.');
    const raw =
      text.match(/(?:for |of )(.+?)['’]s share/)?.[1] ?? text.match(/\b(his|her|their) share/)?.[1];
    const person = personName(raw, ctx, data);
    if (raw && !person) return ask('Whose share do you mean? Say “QR for Rahul’s share” with the name.');
    return { type: 'qr', amount: ctx.split.standard, person };
  }
  if (/^(how much|what(?:'s| is)|show|tell me|check|balance)\b/.test(text)) {
    const raw =
      text.match(
        /(?:of |much |is |show |check )([\p{L}\p{M} '-]+?)['’]s (?:money|balance|funds)/u,
      )?.[1] ??
      text.match(/\b(?:for|belonging to|holding for|held for) (.+)$/)?.[1] ??
      text.match(/\b(his|her|their) (?:money|balance)/)?.[1];
    if (raw) {
      const name = personName(raw.replace(/^of /, ''), ctx, data);
      return name ? { type: 'balance', owner: name } : ask('Whose balance should I check?');
    }
    if (/\b(mine|my|i have|balance)\b/.test(text) && !/\b(owe|debt|his|her|their|share)\b/.test(text))
      return { type: 'balance', owner: null };
    return ask('Ask about your money or a named person’s money.');
  }

  const cash = /\b(cash|wallet|purse|pocket|in hand)\b/.test(text);
  const online = /\b(online|bank|upi|card|digital|account balance online)\b/.test(text);
  const allOfThat = /\b(?:assign|spend|spent|return|returned) (?:all of )?(?:that|it)\b/.test(text);
  const outOf =
    allOfThat ||
    /\b(out of (?:that|it|this)|of that|from that|remaining|rest of (?:it|that)|of it)\b/.test(text);
  const transfer = /^(?:i )?(?:transfer|transferred|move|moved)\b/.test(text);
  const assigning = /\b(belongs? to|assign|owned by|holding for|is for)\b/.test(text);
  const received = text.match(/^(.+?) (?:sent|paid|gave|transferred) me\b/);
  const income = /^(?:i )?(?:got|earned|received|add|deposit|deposited)\b/.test(text);
  const expense = /^(?:i )?(?:spent|spend|paid|expense|record (?:an )?expense)\b/.test(text);
  const setting =
    /^(?:(?:i )?(?:currently |now )?(?:have|hold|set)|i am holding|i'm holding|i've got|my (?:cash|bank|online|wallet|purse|current) (?:account )?(?:balance )?(?:is|has))\b/.test(
      text,
    );
  const debt = text.match(
    /^(?:i )?(lent|lend|borrowed|borrow|repaid|repay|collected|collect|returned|return|owe)\b/,
  )?.[1];
  const owed = text.match(/^(.+?) owes me\b/);
  if (!assigning && !setting && !income && !expense && !received && !debt && !owed && !transfer)
    return ask('Try “I spent 200 in cash” or “How much is mine?”');
  if (
    setting &&
    /\b(to pay|left to|due|more|less|extra|another|increase|decrease|added|reduced|spent|borrowed|received|paid|lent|returned|earned|repaid)\b/.test(
      text,
    )
  )
    return ask(
      'Please say “set” for an existing balance, “add” for new money or “spent” for an expense.',
    );
  if (
    /\b(?:and|then|also)\s+(?:i |add|spent|transfer|set|paid|borrow|give|lend|assign|returned|split|move|received|repay|another|take)\b/.test(
      text,
    )
  )
    return ask('Please give one transaction at a time.');
  const useContext = outOf && ctx.revision === data.revision;
  if (outOf && !useContext)
    return ask('Please restate the amount and account. There is no current balance to refer to.');
  if (assigning && (income || expense || transfer || debt || received || setting))
    return ask('Please separate balance changes from ownership changes.');
  const remaining = allOfThat || /\b(remaining|rest of)\b/.test(text);
  const parsed = amountIn(text);
  if (remaining && (parsed !== undefined || !useContext || ctx.remaining === undefined))
    return ask('What exact amount should I use?');
  const amount = remaining ? ctx.remaining : parsed;
  if (amount === undefined) return ask('How many rupees?', text, 'amount');
  if (!amount && !setting) return ask('The amount must be greater than zero.');
  const account: Account | undefined = cash
    ? 'cash'
    : online
      ? 'online'
      : useContext
        ? ctx.account
        : undefined;
  if (transfer) {
    const fromCash = /\b(?:cash|purse|wallet)\b.*\bto (?:my )?(?:bank|online|upi)\b/.test(text);
    const fromBank = /\b(?:online|bank|upi)\b.*\bto (?:my )?(?:cash|purse|wallet)\b/.test(text);
    if (
      fromCash === fromBank ||
      /\b(?:for|his|her|their|him|them|to (?!my |bank|cash|online|purse|wallet|upi))\b|['’]s/.test(text)
    )
      return ask('Say “transfer” with the amount and direction, such as cash to online.');
    if (
      useContext &&
      (ctx.account !== (fromCash ? 'cash' : 'online') ||
        ctx.remaining === undefined ||
        amount > ctx.remaining)
    )
      return ask('Please restate the transfer amount and direction.');
    return {
      type: 'mutation',
      command: { kind: 'transfer', owner: null, account: fromCash ? 'cash' : 'online', amount },
    };
  }
  if (cash && online) return ask('Please name only one account.');
  const participants = maskNumbers(text);
  if (/\band (?!#|a |the )\p{L}/u.test(participants))
    return ask('Please give one person and one action at a time.');
  const purpose =
    expense &&
    text.match(
      /\bfor (lunch|dinner|breakfast|food|groceries|rent|fuel|petrol|travel|tea|coffee)\b/,
    )?.[1];
  const raw =
    received?.[1] ??
    owed?.[1] ??
    (purpose ? participants.replace('for ' + purpose, '') : participants).match(
      /\b(?:belongs? to|owned by|holding for|is for|from|to|for) ((?!my |cash\b|bank\b|online\b|that\b|me\b)[\p{L}][\p{L} ’'-]*)/u,
    )?.[1] ??
    participants.match(
      /^(?:i )?(?:lent|lend|repaid|repay|owe|returned|return|assign) ([\p{L}\p{M} '-]+?)(?: ₹?#| the remaining)/u,
    )?.[1];
  const person = personName(raw, ctx, data);
  const needPerson = () => ask('Please give the person’s name, or say “somebody else”.', text, 'name');
  if (!person && /\b(him|her|them|his|their)\b/.test(text)) return needPerson();
  if (owed || debt === 'owe') {
    if (!person) return needPerson();
    return {
      type: 'mutation',
      person,
      command: { kind: owed ? 'receivable' : 'payable', person, amount },
    };
  }
  if (!account) return ask('Which account, cash or online?', text, 'account');
  if (useContext && (ctx.account !== account || ctx.remaining === undefined || amount > ctx.remaining))
    return ask(
      'That is more than the referenced amount or refers to a different account. Restate the amount and account.',
    );
  if (assigning) {
    if (!person) return needPerson();
    return {
      type: 'mutation',
      person,
      command: { kind: 'assign', owner: null, to: person, account, amount },
    };
  }
  if (received || (income && person)) {
    if (!person) return needPerson();
    if (/\b(?:for me|mine|my income|as income)\b/.test(text))
      return {
        type: 'mutation',
        person,
        command: { kind: 'income', owner: null, amount, account, note: 'Received from ' + person },
      };
    if (/\b(?:as repayment|debt repayment|paid me back)\b/.test(text))
      return { type: 'mutation', person, command: { kind: 'collect', person, amount, account } };
    if (/\b(?:to hold|for them|their money|for safekeeping)\b/.test(text))
      return { type: 'mutation', person, command: { kind: 'income', owner: person, amount, account } };
    return ask(
      'Is this your income, money held for ' +
        person +
        ', or a repayment? Say “mine”, “hold for them”, or “repayment”.',
      text,
      'ownership',
    );
  }
  if (debt) {
    if (!person) return needPerson();
    const p = findOwner(data.people, person);
    if (debt.startsWith('return')) {
      const held = !!p?.[account],
        payable = !!p?.payable;
      if (held && payable && !/as repayment|held money/.test(text))
        return ask('Return held money or repay your debt?', text, 'return');
      if (/held money/.test(text) || (held && !payable && !/as repayment/.test(text)))
        return {
          type: 'mutation',
          person,
          command: { kind: 'expense', owner: person, account, amount, note: 'Returned held money' },
        };
      if (!payable) return ask('There is no matching debt or held money in that account. Check People.');
    }
    const kind = debt.startsWith('borr')
      ? 'borrow'
      : debt.startsWith('l')
        ? 'lend'
        : debt.startsWith('coll')
          ? 'collect'
          : 'repay';
    return { type: 'mutation', person, command: { kind, amount, account, person } };
  }
  if (
    /\b(their|his|her|someone|somebody|our|joint|belongs|owe|debt|loan)\b|['’]s/.test(text) ||
    (person && !expense)
  )
    return ask('Please specify whose funds to use and the action.');
  if (expense && (person || /\bpaid (?!in\b|cash\b|online\b|by\b|via\b)\p{L}/u.test(text)))
    return ask('Is this spending, returning held money or repaying a debt? Please restate it.');
  if (setting) {
    const held = summarize(data.people).others[account];
    if (held && !/\b(personal|mine|my own)\b/.test(text)) {
      if (!/\b(including others|total held)\b/.test(text))
        return ask(
          'You hold ' +
            rupees(held) +
            ' for others in this account. Is the amount personal or including others?',
          text,
          'scope',
        );
      if (amount < held)
        return ask('That total is less than the amount held for others. Check People first.');
      return { type: 'mutation', command: { kind: 'set', account, owner: null, amount: amount - held } };
    }
  }
  if (purpose)
    return {
      type: 'mutation',
      command: { kind: 'expense', amount, account, owner: null, note: purpose },
    };
  return {
    type: 'mutation',
    command: { kind: setting ? 'set' : income ? 'income' : 'expense', amount, account, owner: null },
  };
}

export function parseIntent(
  input: string,
  session: Session,
  data: Snapshot,
  today = localDay(),
): Intent {
  let text: string;
  try {
    const deletion = deletionIntent(input, data, today);
    if (deletion) return deletion;
    text = normalize(commonInput(input, data, session.followUp?.field));
  } catch (e) {
    return ask(e instanceof LedgerError ? e.message : 'Please restate the command.');
  }
  const follow = session.followUp;
  if (follow) {
    const { field, original } = follow;
    if (field === 'date' || field === 'description' || field === 'direction')
      text = original + ' ' + text;
    if (
      field === 'account' &&
      /^(?:in |my |in my )?(cash|purse|bank(?: account)?|online|wallet|upi)$/.test(text)
    )
      text = original + ' ' + text;
    if (field === 'scope' && /^(personal|mine|my own|including others|total held)$/.test(text))
      text = original + ' ' + text;
    if (
      field === 'amount' &&
      /^(?:₹?\d|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)/.test(
        text,
      )
    )
      text = /^(split|divide)\b/.test(original)
        ? original.replace(/^(split|divide)\b/, '$1 ' + text)
        : original + ' ' + text;
    if (field === 'count' && !/^(?:split|divide)\b/.test(text)) text = original + ' between ' + text;
    if (
      field === 'name' &&
      /\b(?:borrow|lend|assign|collect|repaid|repay|allocate)\b/.test(original) &&
      /^[\p{L}\p{M}' -]+$/u.test(text) &&
      text.split(' ').length <= 3
    ) {
      text = original.replace(/\b(him|her|them)\b/g, '') + ' to ' + text;
    } else if (field === 'name' && /^[\p{L}\p{M}' -]+$/u.test(text) && text.split(' ').length <= 3)
      text =
        original.replace(/\b(him|her|them)\b/g, text) +
        (/(?:him|her|them)\b/.test(original) ? '' : ' to ' + text);
    if (field === 'ownership' || field === 'return') {
      if (/^(mine|my income|income|for me)$/.test(text)) text = original + ' as income';
      else if (/^(hold for them|hold|theirs|their money|held money|to hold)$/.test(text))
        text = original + (field === 'return' ? ' held money' : ' to hold');
      else if (/^(repayment|repay|debt|repay my debt)$/.test(text)) text = original + ' as repayment';
    }
  }
  try {
    return recognize(text, session, data, parse, today);
  } catch (e) {
    return ask(e instanceof LedgerError ? e.message : 'Please restate the command.');
  }
}

export function describeCommand(c: Command) {
  const value = rupees(c.amount);
  if (c.settlement)
    return (
      'Confirm you verified ' +
      value +
      ' received in ' +
      ('account' in c ? c.account : '') +
      ' · ' +
      c.description
    );
  if (c.participants) {
    const { share } = allocation(c.amount, c.participants);
    return (
      'Pay ' +
      value +
      ' for ' +
      c.description +
      ' from ' +
      ('account' in c ? c.account : '') +
      '. Your share ' +
      rupees(share) +
      ', others owe ' +
      rupees(c.amount - share)
    );
  }
  if (c.editId) return 'Update ' + c.description + ' · ' + value + ' · ' + c.category;
  if ('owner' in c) {
    const owner = c.owner === null ? 'your' : c.owner + '’s';
    switch (c.kind) {
      case 'assign':
        return (
          'Assign ' +
          value +
          ' of ' +
          owner +
          ' ' +
          c.account +
          ' money to ' +
          c.to +
          ' without changing total held'
        );
      case 'set':
        return 'Set ' + owner + ' ' + c.account + ' balance to ' + value;
      case 'transfer':
        return (
          'Transfer ' +
          value +
          ' from ' +
          owner +
          ' ' +
          c.account +
          ' to ' +
          (c.account === 'cash' ? 'online' : 'cash')
        );
      case 'income':
        return 'Add ' + value + ' to ' + owner + ' ' + c.account + ' balance';
      case 'expense':
        return (
          (c.owner === null ? 'Spend ' : 'Return ') +
          value +
          ' from ' +
          owner +
          ' ' +
          c.account +
          ' balance' +
          (c.owner === null && c.description ? ' for ' + c.description : '')
        );
    }
  }
  if (!('account' in c))
    return (
      'Record ' +
      value +
      (c.kind === 'payable' ? ' you owe ' : ' owed to you by ') +
      c.person +
      ' without moving money'
    );
  const verbs = { lend: 'Lend to ', borrow: 'Borrow from ', repay: 'Repay ', collect: 'Collect from ' };
  return verbs[c.kind] + c.person + ' · ' + value + ' · your ' + c.account;
}
