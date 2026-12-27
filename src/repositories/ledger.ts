import { allocation, details, readBills } from './expenses.ts';
import { changeLayout, defaultLayout, type LayoutChange } from '../ledger/dashboard.ts';
import type { Database } from '../database/migrations.ts';
import { cleanName, empty, SELF } from '../ledger/rules.ts';
import type { Command, Entry, Owner, Person, Posting, Snapshot } from '../types/ledger.ts';
import { LedgerError } from '../utils/money.ts';

export async function resolveOwner(db: Database, value: Owner): Promise<Person> {
  if (value === null) {
    const personal = await db.getFirstAsync<Person>('SELECT * FROM balances WHERE id = ?', SELF);
    if (!personal) throw new LedgerError('Your wallet could not be found.');
    return personal;
  }
  const name = cleanName(value);
  const key = name.toLowerCase();
  const found = await db.getFirstAsync<Person>(
    'SELECT * FROM balances WHERE id = (SELECT id FROM people WHERE name_key = ?)',
    key,
  );
  if (found) return found;
  const result = await db.runAsync('INSERT INTO people(name, name_key) VALUES (?, ?)', name, key);
  return { id: result.lastInsertRowId, name, ...empty };
}

export async function append(db: Database, command: Command, postings: Posting[]) {
  const note = command.note?.trim() ?? '';
  if (note.length > 200) throw new LedgerError('Keep the note under 201 characters.');
  const { day, description, category } = await details(db, command);
  const entry = await db.runAsync(
    'INSERT INTO entries(kind, amount, note, created, day, description, category) VALUES (?, ?, ?, ?, ?, ?, ?)',
    command.kind,
    command.amount,
    note,
    Date.now(),
    day,
    description,
    category,
  );
  const id = entry.lastInsertRowId;
  if (command.settlement !== undefined)
    await db.runAsync('INSERT INTO receipts VALUES (?,?)', id, command.settlement);
  if (command.participants) {
    if (command.kind !== 'expense' || command.owner !== null)
      throw new LedgerError('Use your own account for a split.');
    const { share, participants } = allocation(command.amount, command.participants);
    await db.runAsync('INSERT INTO bills VALUES (?,?)', id, share);
    for (const p of participants) {
      const person = await resolveOwner(db, p.name);
      await db.runAsync(
        'INSERT INTO participants(bill,person,amount) VALUES(?,?,?)',
        id,
        person.id,
        p.amount,
      );
    }
  }
  for (const [leg, change] of postings.entries()) {
    await db.runAsync(
      'INSERT INTO postings(entry, leg, person, bucket, delta) VALUES (?, ?, ?, ?, ?)',
      entry.lastInsertRowId,
      leg,
      change.person,
      change.bucket,
      change.delta,
    );
  }
}

const historyQuery = `
    SELECT e.*, bill.share, paid.participant settlement, r.created AS undone, d.root AS deletionRoot, a.person AS ownerId, p.name, a.bucket, a.delta, q.name AS otherName, b.bucket AS otherBucket
    FROM entries e
    JOIN postings a ON a.entry=e.id AND a.leg=0
    JOIN people p ON p.id=a.person
    LEFT JOIN postings b ON b.entry=e.id AND b.leg=1
    LEFT JOIN people q ON q.id=b.person
    LEFT JOIN bills bill ON bill.entry=e.id LEFT JOIN receipts paid ON paid.entry=e.id
    LEFT JOIN reversals r ON r.entry=e.id LEFT JOIN expense_deletions d ON d.entry=e.id AND d.restored=0`;

// Restoring removes one reversal per leg of the group. Count each closed
// audit row twice so the revision still advances by one per restored entry.
async function revision(db: Database) {
  const result = await db.getFirstAsync<{ version: number }>(
    'SELECT (SELECT count(*) FROM entries) + (SELECT count(*) FROM reversals) + (SELECT count(*) FROM edits) + 2*(SELECT count(*) FROM expense_deletions WHERE restored!=0) + (SELECT epoch FROM preferences) AS version',
  );
  return result!.version;
}

export async function requireRevision(db: Database, expected: number) {
  if (expected !== (await revision(db)))
    throw new LedgerError('The ledger changed. Review it and try again.');
}

export async function reverseLatest(db: Database, expectedId: number) {
  const result = await db.runAsync(
    `INSERT INTO reversals(entry, created)
    SELECT id, ? FROM entries WHERE id=? AND id=(
      SELECT max(id) FROM entries WHERE id NOT IN (SELECT entry FROM reversals)
    )`,
    Date.now(),
    expectedId,
  );
  if (!result.changes) throw new LedgerError('That entry is no longer the latest transaction.');
}

async function preferences(db: Database) {
  const row = await db.getFirstAsync<{
    upi: string | null;
    payee: string | null;
    hidden: number;
    dashboard: string | null;
  }>('SELECT * FROM preferences');
  return {
    receiver: row?.upi && row.payee ? { id: row.upi, name: row.payee } : null,
    hidden: !!row?.hidden,
    layout: row?.dashboard ? JSON.parse(row.dashboard) : defaultLayout(),
  };
}

export async function editDashboard(db: Database, change: LayoutChange) {
  const current = await preferences(db);
  await db.runAsync(
    'UPDATE preferences SET dashboard=?',
    JSON.stringify(changeLayout(current.layout, change)),
  );
}

export async function readSnapshot(db: Database, limit: number): Promise<Snapshot> {
  const people = await db.getAllAsync<Person>('SELECT * FROM balances ORDER BY id');
  const history = await db.getAllAsync<Entry>(historyQuery + ' ORDER BY e.id DESC LIMIT ?', limit + 1);
  const latest =
    history.find((e) => e.undone === null) ??
    (history.length > limit
      ? await db.getFirstAsync<Entry>(historyQuery + ' WHERE r.entry IS NULL ORDER BY e.id DESC LIMIT 1')
      : null);
  const expenseQuery = historyQuery.replace(
    'SELECT e.*',
    'SELECT COALESCE(bill.share,e.amount) spent,e.*',
  );
  const active = await db.getAllAsync<Snapshot['expenses'][number]>(
    expenseQuery + " WHERE e.kind='expense' AND r.entry IS NULL ORDER BY e.day DESC,e.id DESC",
  );
  const deletedExpenses = await db.getAllAsync<Snapshot['expenses'][number]>(
    expenseQuery + ' WHERE d.root=e.id ORDER BY d.id DESC',
  );
  // Only currently active receipts or receipts included in the open deletion.
  const receipts = await db.getAllAsync<{ bill: number; cash: number; online: number }>(`
    SELECT m.bill, SUM(CASE WHEN p.bucket='cash' THEN p.delta ELSE 0 END) cash,
      SUM(CASE WHEN p.bucket='online' THEN p.delta ELSE 0 END) online
    FROM receipts x JOIN participants m ON m.id=x.participant
    JOIN postings p ON p.entry=x.entry AND p.leg=0
    LEFT JOIN reversals r ON r.entry=x.entry
    LEFT JOIN expense_deletions d ON d.entry=x.entry AND d.restored=0
    WHERE r.entry IS NULL OR d.root=m.bill GROUP BY m.bill`);
  const byBill = new Map(receipts.map(({ bill, cash, online }) => [bill, { cash, online }]));
  for (const e of [...active, ...deletedExpenses]) if (e.share) e.receipts = byBill.get(e.id);
  const rules = await db.getAllAsync<{ keyword: string; category: string }>(
    'SELECT * FROM category_rules',
  );
  return {
    expenses: active.filter((e) => e.ownerId === SELF),
    otherExpenses: active.filter((e) => e.ownerId !== SELF),
    deletedExpenses,
    bills: await readBills(db),
    mappings: Object.fromEntries(rules.map((r) => [r.keyword, r.category])),
    people,
    history: history.slice(0, limit),
    hasMore: history.length > limit,
    revision: await revision(db),
    latest,
    ...(await preferences(db)),
  };
}

export async function setHidden(db: Database, hidden: boolean) {
  await db.runAsync('UPDATE preferences SET hidden = ?', hidden ? 1 : 0);
}
