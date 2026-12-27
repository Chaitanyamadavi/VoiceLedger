import { walletHindi } from './replies.ts';
import { hi } from '../i18n/hindi.ts';
import { dialogue } from './language.ts';
import { correct } from './corrections.ts';
import { spending } from '../ledger/spending.ts';
import { localDay } from '../utils/dates.ts';
import { cardLabels, type LayoutChange } from '../ledger/dashboard.ts';
import { findOwner, summarize, outstanding } from '../ledger/rules.ts';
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
export type Reply = {
  hindi?: string;
  message: string;
  session: Conversation;
  path?: Destination;
  request?: number;
  participant?: number;
};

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
  today = localDay(),
): Promise<Reply> {
  const text = dialogue(input);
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
      if (pending.kind === 'save') {
        try {
          const command = correct(input, pending.command, data, today);
          if (command) {
            const description = describeCommand(command);
            const person =
              'person' in command
                ? command.person
                : command.kind === 'assign'
                  ? (command.to ?? undefined)
                  : (command.owner ?? pending.person);
            return {
              message: 'Updated. ' + description + ' · ' + command.day + '? Confirm or cancel.',
              session: { ...session, pending: { ...pending, command, description, person } },
            };
          }
        } catch (e) {
          return {
            message: e instanceof LedgerError ? e.message : 'Check this correction.',
            session: context,
          };
        }
      }
      return {
        message: 'Change one field, confirm or cancel. ' + pending.description + '?',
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
      hindi:
        'दर्ज किया। ' +
        (c.participants ? 'हर हिस्से के लिए साझा बिल देखें। ' : '') +
        (c.kind === 'assign' && owner
          ? walletHindi(personal) + ' ' + walletHindi(owner)
          : 'person' in c && owner
            ? owner.name +
              ' से मिलने हैं ' +
              rupees(owner.receivable) +
              ', देने हैं ' +
              rupees(owner.payable) +
              '।'
            : walletHindi('owner' in c && c.owner && owner ? owner : personal)),
      message: c.participants ? 'Saved. Open Splits to request each share. ' + message : message,
      session: {
        account,
        person: person ?? session.person,
        remaining,
        revision: result.revision,
        split: c.participants ? undefined : session.split,
      },
    };
  }
  const intent = parseIntent(input, session, data, today);
  const next = { ...session, followUp: undefined };
  switch (intent.type) {
    case 'spending': {
      const q = intent.query;
      const result = spending(data.expenses, q);
      const biggest = result.byCategory[0];
      const total =
        rupees(result.total) + ' · cash ' + rupees(result.cash) + ', online ' + rupees(result.online);
      const summary =
        (q.term ? q.term + ' · ' : '') +
        (q.start === '1000-01-01'
          ? 'All dates'
          : q.start === q.end
            ? q.start
            : q.start + ' to ' + q.end) +
        ' · ' +
        total;
      const list = result.items
        .slice(0, 8)
        .map((e) => e.description + ' ' + rupees(e.spent))
        .join(', ');
      return {
        hindi:
          (q.top && biggest
            ? 'सबसे ज़्यादा खर्च ' + hi(biggest.name) + ' पर ' + rupees(biggest.total) + '। '
            : '') +
          (q.term ? hi(q.term) + ' · ' : '') +
          (q.start === '1000-01-01'
            ? 'सभी दिन'
            : q.start === q.end
              ? q.start
              : q.start + ' से ' + q.end) +
          ' · कुल खर्च ' +
          rupees(result.total) +
          ' · नकद ' +
          rupees(result.cash) +
          ', ऑनलाइन ' +
          rupees(result.online) +
          (q.list && list
            ? '। ' +
              result.items
                .slice(0, 8)
                .map((e) => hi(e.description) + ' ' + rupees(e.spent))
                .join(', ') +
              (result.items.length > 8 ? ' और ' + (result.items.length - 8) + ' खर्च' : '')
            : ''),
        message:
          (q.top && biggest
            ? 'Most spent on ' + biggest.name + ', ' + rupees(biggest.total) + '. '
            : '') +
          summary +
          (q.list && list
            ? '. ' +
              list +
              (result.items.length > 8 ? ' and ' + (result.items.length - 8) + ' more.' : '')
            : ''),
        session: next,
      };
    }
    case 'owed': {
      const due = outstanding(data.bills, summarize(data.people).others.receivable);
      const rows = data.people
        .filter((p) => p.id !== 1)
        .map((p) => {
          const loans = intent.payable ? p.payable : p.receivable;
          const splits = intent.payable ? 0 : (due.byName.get(p.name) ?? 0);
          return loans || splits ? p.name + ' ' + rupees(loans + splits) : '';
        })
        .filter(Boolean);
      return {
        hindi: rows.length
          ? (intent.payable ? 'आपको देने हैं · ' : 'आपको मिलने हैं · ') + rows.join(', ')
          : 'कोई बकाया नहीं।',
        message: rows.length
          ? (intent.payable ? 'You owe ' : 'Owed to you · ') + rows.join(', ')
          : 'No outstanding payments.',
        session: next,
      };
    }
    case 'ask':
      return { message: intent.message, session: { ...session, followUp: intent.followUp } };
    case 'balance': {
      const p = findOwner(data.people, intent.owner);
      if (!p)
        return { message: 'I could not find that person. Check People for their name.', session: next };
      return {
        hindi: walletHindi(p),
        message: balance(p),
        session: { ...next, person: intent.owner ?? next.person },
      };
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
      return {
        hindi:
          count -
          extra +
          ' लोग ' +
          rupees(standard) +
          ' प्रति व्यक्ति' +
          (extra ? ' और ' + extra + ' लोग ' + rupees(standard + 1) + ' प्रति व्यक्ति' : '') +
          '।',
        message,
        session: { person: next.person, split: result },
      };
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
        hindi:
          (intent.person ? intent.person + ' से ' : '') +
          rupees(intent.amount) +
          ' का भुगतान अनुरोध। कोई भुगतान दर्ज नहीं हुआ।',
        request: intent.amount,
        participant: intent.participant,
      };
    case 'mutation': {
      const description = describeCommand(intent.command);
      return {
        message:
          description +
          ' · ' +
          (intent.command.day === today ? 'today' : intent.command.day) +
          '? Please confirm or cancel.',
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
        hindi:
          hi(titles[entry.kind]) +
          ' · ' +
          hi(entry.name) +
          ' · ' +
          rupees(entry.amount) +
          ' · ' +
          hi(entry.bucket) +
          '। यह लेनदेन वापस लूँ? हाँ कहें या रद्द करें।',
        message: description + '? Please confirm or cancel.',
        session: {
          ...next,
          pending: { kind: 'undo', revision: data.revision, description, id: entry.id },
        },
      };
    }
  }
}
