import { cardLabels, type LayoutChange } from '../ledger/dashboard.ts';
import { findOwner, summarize } from '../ledger/rules.ts';
import type { Command, Person, Snapshot } from '../types/ledger.ts';
import { decimalInput, LedgerError, rupees } from '../utils/money.ts';
import { splitBill } from '../utils/tools.ts';
import { describeCommand, parseIntent, type Intent, type Session } from './intent.ts';
import { titles } from '../utils/entries.ts';

type Pending = { revision: number; description: string } & (
  { kind: 'save'; command: Command; person?: string } | { kind: 'undo'; id: number }
);
export type Conversation = Session & { pending?: Pending };
type LedgerPort = {
  execute: (command: Command, expected: number) => Promise<Snapshot>;
  undo: (id: number, expected: number) => Promise<Snapshot>;
  dashboard: (change: LayoutChange) => Promise<Snapshot>;
};
type Destination = Extract<Intent, { type: 'navigate' }>['path'];
export type Reply = { message: string; session: Conversation; path?: Destination; request?: number };

function balance(p: Person) {
  return (
    p.name +
    ' · cash ' +
    rupees(p.cash) +
    ', online ' +
    rupees(p.online) +
    ', total ' +
    rupees(p.cash + p.online) +
    '.'
  );
}

export async function respond(
  input: string,
  context: Conversation,
  data: Snapshot,
  ledger: LedgerPort,
): Promise<Reply> {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, '');
  const { pending, ...session } = context;
  if (text === 'reset conversation') return { message: 'Conversation cleared.', session: {} };
  if (/^(cancel|stop|no|no thanks|discard|never mind|nevermind)$/.test(text)) {
    return { message: 'Cancelled. No changes made.', session: { ...session, followUp: undefined } };
  }
  if (data.hidden)
    return {
      message: 'Amounts are hidden. Use the eye on Home before using financial commands.',
      session: {},
    };
  if (pending) {
    if (!/^(confirm|yes|yes please|yes confirm|save|save it|go ahead)$/.test(text)) {
      return {
        message: 'Please confirm or cancel first. ' + pending.description + '?',
        session: context,
      };
    }
    if (pending.revision !== data.revision)
      throw new LedgerError('Your ledger changed. Please start again.');
    if (pending.kind === 'undo') {
      await ledger.undo(pending.id, pending.revision);
      return { message: 'Undone. The original entry is marked in History.', session: {} };
    }
    const c = pending.command;
    const result = await ledger.execute(c, pending.revision);
    const { personal } = summarize(result.people);
    const account = 'account' in c ? c.account : undefined;
    const person = pending.person;
    const owner = person ? findOwner(result.people, person) : undefined;
    let message = 'Saved. ' + balance(personal);
    let remaining: number | undefined;
    if (c.kind === 'assign' && owner) {
      message =
        'Your personal ' +
        c.account +
        ' balance is ' +
        rupees(personal[c.account]) +
        '. You hold ' +
        rupees(owner[c.account]) +
        ' ' +
        c.account +
        ' for ' +
        owner.name +
        '.';
      remaining =
        session.revision === data.revision &&
        session.account === c.account &&
        session.remaining !== undefined &&
        session.remaining >= c.amount
          ? session.remaining - c.amount
          : personal[c.account];
    } else if ('owner' in c && c.owner !== null && owner) message = 'Saved. ' + balance(owner);
    else if ('person' in c && owner)
      message =
        'Saved. ' +
        owner.name +
        ' owes you ' +
        rupees(owner.receivable) +
        '. You owe ' +
        rupees(owner.payable) +
        '.';
    else if (c.kind === 'set' || c.kind === 'income') remaining = c.amount;
    else if (c.kind === 'expense') remaining = personal[c.account];
    return {
      message,
      session: {
        account,
        person: person ?? session.person,
        remaining,
        revision: result.revision,
        split: session.split,
      },
    };
  }
  const intent = parseIntent(input, session, data);
  const next = { ...session, followUp: undefined };
  switch (intent.type) {
    case 'ask':
      return { message: intent.message, session: { ...session, followUp: intent.followUp } };
    case 'balance': {
      const p = findOwner(data.people, intent.owner);
      if (!p)
        return { message: 'I could not find that person. Check People for their name.', session: next };
      return { message: balance(p), session: { ...next, person: intent.owner ?? next.person } };
    }
    case 'layout':
      await ledger.dashboard(intent.change);
      return { message: cardLabels[intent.change.card] + ' updated on Home.', session: next };
    case 'navigate':
      return {
        message: 'Opening ' + (intent.path.slice(1) || 'Home') + '.',
        session: next,
        path: intent.path,
      };
    case 'split': {
      const result = splitBill(decimalInput(intent.amount), String(intent.count));
      const { standard, extra, count } = result;
      const message = extra
        ? count -
          extra +
          ' pay ' +
          rupees(standard) +
          ' and ' +
          extra +
          ' pay ' +
          rupees(standard + 1) +
          '.'
        : count + ' people pay ' + rupees(standard) + ' each.';
      return { message, session: { person: next.person, split: result } };
    }
    case 'qr':
      return {
        message:
          'Request ' +
          rupees(intent.amount) +
          (intent.person ? ' from ' + intent.person : '') +
          '. Check your receiving details. No payment recorded.',
        session: { ...next, person: intent.person ?? next.person },
        path: '/upi',
        request: intent.amount,
      };
    case 'mutation': {
      const description = describeCommand(intent.command);
      return {
        message: description + '? Please confirm or cancel.',
        session: {
          ...next,
          pending: {
            kind: 'save',
            revision: data.revision,
            description,
            command: intent.command,
            person: intent.person,
          },
        },
      };
    }
    case 'undo': {
      const entry = data.latest;
      if (!entry) return { message: 'There is no transaction to undo.', session: next };
      const description =
        'Undo ' +
        titles[entry.kind] +
        ' · ' +
        entry.name +
        ' · ' +
        rupees(entry.amount) +
        ' · ' +
        entry.bucket +
        (entry.otherName ? ' → ' + entry.otherName : '');
      return {
        message: description + '? Please confirm or cancel.',
        session: {
          ...next,
          pending: { kind: 'undo', revision: data.revision, description, id: entry.id },
        },
      };
    }
  }
}
