export type Account = 'cash' | 'online';
export type Bucket = Account | 'receivable' | 'payable';
export type Balances = Record<Bucket, number>;
export type Person = Balances & { id: number; name: string };

// null selects the personal wallet. An empty name means an unnamed third party.
export type Owner = string | null;
export type DebtKind = 'lend' | 'borrow' | 'collect' | 'repay' | 'receivable' | 'payable';
export type Command = { amount: number; note?: string } & (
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
  created: number;
  name: string;
  bucket: Bucket;
  delta: number;
  otherName: string | null;
  otherBucket: Bucket | null;
};

export type Snapshot = {
  people: Person[];
  history: Entry[];
  hasMore: boolean;
  hidden: boolean;
};
