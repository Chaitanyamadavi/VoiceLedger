import type { Balances, Bill, Command, Owner, Person, Posting } from '../types/ledger.ts';
import { checkedPaise, LedgerError } from '../utils/money.ts';

export const SELF = 1;
export const UNNAMED = 'somebody else';
export const empty: Balances = { cash: 0, online: 0, receivable: 0, payable: 0 };

function normalizeName(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ').normalize('NFC');
  return !name || name.toLowerCase() === UNNAMED.toLowerCase() ? UNNAMED : name;
}

export function findOwner(people: Person[], value: Owner) {
  if (value === null) return people.find((p) => p.id === SELF);
  const key = normalizeName(value).toLowerCase();
  return people.find((p) => p.id !== SELF && p.name.toLowerCase() === key);
}

export function cleanName(value: string): string {
  const name = normalizeName(value);
  if (name.toLowerCase() === 'you' || name.length > 60) {
    throw new LedgerError('Use a name other than “You”, up to 60 characters.');
  }
  return name;
}

export function summarize(people: Person[]) {
  const personal = people.find((p) => p.id === SELF);
  if (!personal) throw new LedgerError('Your wallet could not be found.');
  const others = { ...empty };
  for (const p of people) {
    if (p.id === SELF) continue;
    for (const key of Object.keys(empty) as (keyof Balances)[]) {
      others[key] = checkedPaise(others[key] + p[key]);
    }
  }
  const cash = checkedPaise(personal.cash + others.cash);
  const online = checkedPaise(personal.online + others.online);
  return { personal, others, cash, online, total: checkedPaise(cash + online) };
}

// The first posting describes the selected owner or the debt counterparty.
// A second leg moves funds without creating another history entry.
export function plan(command: Command, primary: Person, destination?: Person): Posting[] {
  const { kind } = command;
  const amount = checkedPaise(command.amount);
  if (!amount && kind !== 'set') throw new LedgerError('Enter an amount greater than zero.');
  if ('account' in command && command.account !== 'cash' && command.account !== 'online') {
    throw new LedgerError('Select cash or online.');
  }
  const person = primary.id;
  if ('owner' in command) {
    const bucket = command.account;
    const available = primary[bucket];
    if (kind === 'set') {
      if (available === amount) throw new LedgerError('This balance is already set.');
      return [{ person, bucket, delta: amount - available }];
    }
    if (kind === 'income') return [{ person, bucket, delta: amount }];
    if (amount > available) throw new LedgerError('This owner has insufficient funds in that account.');
    const debit = { person, bucket, delta: -amount };
    if (kind === 'expense') return [debit];
    if (kind === 'transfer') {
      return [debit, { person, bucket: bucket === 'cash' ? 'online' : 'cash', delta: amount }];
    }
    if (kind === 'assign') {
      if (!destination || destination.id === person)
        throw new LedgerError('Choose two different owners.');
      return [debit, { person: destination.id, bucket, delta: amount }];
    }
  } else {
    if (person === SELF) throw new LedgerError('Select another person.');
    if (kind === 'receivable' || kind === 'payable') return [{ person, bucket: kind, delta: amount }];
    if (kind === 'lend' || kind === 'borrow' || kind === 'collect' || kind === 'repay') {
      const bucket = kind === 'lend' || kind === 'collect' ? 'receivable' : 'payable';
      const settling = kind === 'collect' || kind === 'repay';
      if (settling && primary[bucket] < amount)
        throw new LedgerError('Payment exceeds the outstanding debt.');
      return [
        { person, bucket, delta: settling ? -amount : amount },
        {
          person: SELF,
          bucket: command.account,
          delta: kind === 'lend' || kind === 'repay' ? -amount : amount,
        },
      ];
    }
  }
  throw new LedgerError('Select a valid action.');
}

// Split dues count toward money owed but do not become loans or wallet postings.
export function outstanding(bills: Bill[], loans: number) {
  const byName = new Map<string, number>();
  let total = 0;
  for (const bill of bills)
    for (const m of bill.participants) {
      total = checkedPaise(total + m.due);
      byName.set(m.name, (byName.get(m.name) ?? 0) + m.due);
    }
  return { byName, splitTotal: total, receivable: checkedPaise(total + loans) };
}
