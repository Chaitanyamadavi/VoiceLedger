import type { Layout } from '../ledger/dashboard.ts';
export type Account = 'cash' | 'online';
export type Bucket = Account | 'receivable' | 'payable';
export type Balances = Record<Bucket, number>;
export type Person = Balances & { id: number; name: string };

// null selects the personal wallet. An empty name means an unnamed third party.
export type Owner = string | null;
export type DebtKind = 'lend' | 'borrow' | 'collect' | 'repay' | 'receivable' | 'payable';
export type Command = {
  amount: number;
  note?: string;
  day?: string;
  description?: string;
  category?: string;
  remember?: boolean;
  participants?: string[];
  settlement?: number;
  editId?: number;
} & (
  | { kind: 'income' | 'expense' | 'set' | 'transfer'; account: Account; owner: Owner }
  | { kind: 'assign'; account: Account; owner: Owner; to: Owner }
  | { kind: 'lend' | 'borrow' | 'collect' | 'repay'; account: Account; person: string }
  | { kind: 'receivable' | 'payable'; person: string }
);
export type Kind = Command['kind'];
export type Posting = { person: number; bucket: Bucket; delta: number };
export type Entry = {
  id: number;
  kind: Kind;
  amount: number;
  note: string;
  day: string;
  description: string;
  category: string;
  share: number | null;
  settlement: number | null;
  created: number;
  undone: number | null;
  ownerId: number;
  deletionRoot: number | null;
  name: string;
  bucket: Bucket;
  delta: number;
  otherName: string | null;
  otherBucket: Bucket | null;
};

export type Snapshot = {
  revision: number;
  latest: Entry | null;
  layout: Layout;
  people: Person[];
  expenses: Expense[];
  otherExpenses: Expense[];
  deletedExpenses: Expense[];
  bills: Bill[];
  mappings: Record<string, string>;
  receiver: Receiver | null;
  history: Entry[];
  hasMore: boolean;
  hidden: boolean;
};

export type Expense = Entry & { bucket: Account; spent: number; receipts?: Record<Account, number> };
export type Participant = { id: number; name: string; amount: number; due: number };
export type Bill = {
  id: number;
  description: string;
  day: string;
  amount: number;
  share: number;
  account: Account;
  participants: Participant[];
};
export type Receiver = { id: string; name: string };
