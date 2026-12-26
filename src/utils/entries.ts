import type { Account, Entry, Kind } from '../types/ledger';

export const titles: Record<Kind, string> = {
  income: 'Add money',
  expense: 'Expense',
  set: 'Set balance',
  transfer: 'Transfer',
  assign: 'Assign ownership',
  lend: 'Lend',
  borrow: 'Borrow',
  collect: 'Collect',
  repay: 'Repay',
  receivable: 'Already owed to me',
  payable: 'I already owe',
};

export const guidance: Record<Kind, string> = {
  income: 'Add new income or money received for an owner. For an opening balance, use Set balance.',
  expense: 'Deduct a payment from one owner’s balance.',
  set: 'Replace only this owner’s balance in the selected account. This does not record income.',
  transfer: 'Move money between accounts for the same owner.',
  assign: 'Move an existing amount between owners in the same account. Total held stays the same.',
  lend: 'Pay from your money and increase what this person owes you.',
  borrow: 'Receive money into your account and increase what you owe.',
  collect: 'Receive a payment into your account and reduce what this person owes you.',
  repay: 'Pay from your account and reduce what you owe this person.',
  receivable: 'Add an existing debt owed to you. Cash and online balances stay unchanged.',
  payable: 'Add an existing debt you owe. Cash and online balances stay unchanged.',
};

export const accounts: { title: string; value: Account }[] = [
  { title: 'Cash', value: 'cash' },
  { title: 'Online', value: 'online' },
];

export function describe(entry: Entry, money: (amount: number) => string) {
  const { name, bucket, otherName, otherBucket, amount, delta, kind } = entry;
  switch (kind) {
    case 'assign':
      return `${name} → ${otherName} · ${bucket}`;
    case 'transfer':
      return `${name} · ${bucket} → ${otherBucket}`;
    case 'set':
      return `${name} · ${bucket} · was ${money(amount - delta)}`;
    case 'receivable':
    case 'payable':
      return `${name} · debt only`;
    case 'lend':
    case 'borrow':
    case 'repay':
    case 'collect':
      return `${name} · your ${otherBucket}`;
    default:
      return `${name} · ${bucket}`;
  }
}
