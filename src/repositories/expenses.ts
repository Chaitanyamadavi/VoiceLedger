import type { Database } from '../database/migrations.ts';
import type { Bill, Command, Participant, Receiver } from '../types/ledger.ts';
import { LedgerError, decimalInput } from '../utils/money.ts';
import { splitBill, paymentRequest } from '../utils/tools.ts';
import { keyOf, label, categoryFor } from '../ledger/spending.ts';
import { occurrence } from '../utils/dates.ts';
import { cleanName, SELF } from '../ledger/rules.ts';

export async function details(db: Database, c: Command) {
  const day = occurrence(c.day);
  const description = label(
    c.description?.trim() || c.note?.trim() || (c.kind === 'expense' ? 'Expense' : c.kind),
    200,
  );
  if (c.kind !== 'expense') return { day, description, category: '' };
  const key = keyOf(description);
  const rule = await db.getFirstAsync<{ category: string }>(
    'SELECT category FROM category_rules WHERE keyword=?',
    key,
  );
  const category = label(c.category || rule?.category || categoryFor(description));
  if (c.remember)
    await db.runAsync(
      'INSERT OR REPLACE INTO category_rules(keyword,category) VALUES (?,?)',
      key,
      category,
    );
  return { day, description, category };
}

export function allocation(amount: number, names: string[]) {
  const count = names.length + 1;
  if (count > 100) throw new LedgerError('Split between 2 and 100 people including you.');
  const { standard, extra } = splitBill(decimalInput(amount), String(count));
  const participants = names.map((name, i) => ({
    name: cleanName(name || 'Guest ' + (i + 1)),
    amount: standard + (i + 1 < extra ? 1 : 0),
  }));
  if (new Set(participants.map((p) => keyOf(p.name))).size !== names.length)
    throw new LedgerError('Give each participant a distinct name.');
  return { share: standard + (extra ? 1 : 0), participants };
}
export async function readBills(db: Database) {
  const bills = await db.getAllAsync<
    Omit<Bill, 'participants'>
  >(`SELECT e.id,e.description,e.day,e.amount,b.share,p.bucket account
 FROM bills b JOIN entries e ON e.id=b.entry JOIN postings p ON p.entry=e.id AND p.leg=0
 WHERE NOT EXISTS (SELECT 1 FROM reversals WHERE entry=e.id) ORDER BY e.id DESC`);
  const members = await db.getAllAsync<Participant & { bill: number }>(
    'SELECT id,name,amount,due,bill FROM dues ORDER BY id',
  );
  const groups = new Map<number, Participant[]>();
  for (const { bill, ...m } of members) {
    if (!Number.isSafeInteger(m.due) || m.due < 0 || m.due > m.amount)
      throw new LedgerError('Invalid outstanding amount.');
    const group = groups.get(bill) ?? [];
    group.push(m);
    groups.set(bill, group);
  }
  return bills.map((b) => ({ ...b, participants: groups.get(b.id) ?? [] }));
}

export async function receipt(db: Database, c: Command) {
  if (c.kind !== 'income' || c.owner !== null || !c.settlement)
    throw new LedgerError('Choose an outstanding share.');
  const row = await db.getFirstAsync<Participant & { day: string }>(
    'SELECT d.*,e.day FROM dues d JOIN entries e ON d.bill=e.id WHERE d.id=?',
    c.settlement,
  );
  if (row && occurrence(c.day) < row.day) throw new LedgerError('Payment cannot precede the bill.');
  if (!row || c.amount > row.due) throw new LedgerError('This payment exceeds the remaining share.');
  return { ...c, note: 'Split payment from ' + row.name };
}

export async function editExpense(db: Database, c: Command) {
  if (
    c.kind !== 'expense' ||
    !c.editId ||
    !Number.isSafeInteger(c.amount) ||
    c.amount <= 0 ||
    !['cash', 'online'].includes(c.account)
  )
    throw new LedgerError('Check expense details.');
  const owner =
    c.owner === null
      ? SELF
      : (
          await db.getFirstAsync<{ id: number }>(
            'SELECT id FROM people WHERE name_key=?',
            cleanName(c.owner).toLowerCase(),
          )
        )?.id;
  if (!owner) throw new LedgerError('Select an active expense.');
  const old = await db.getFirstAsync<{
    amount: number;
    bucket: string;
    share: number | null;
    day: string;
  }>(
    `SELECT e.*,a.bucket,b.share FROM entries e
 JOIN postings a ON a.entry=e.id AND a.leg=0 LEFT JOIN bills b ON b.entry=e.id
 WHERE e.id=? AND e.kind='expense' AND a.person=? AND NOT EXISTS (SELECT 1 FROM reversals WHERE entry=e.id)`,
    c.editId,
    owner,
  );
  if (!old) throw new LedgerError('Select an active expense.');
  if (old.amount !== c.amount || old.bucket !== c.account) {
    if (old.share !== null)
      throw new LedgerError('Split amounts and accounts are fixed. Undo and recreate the bill.');
    const set = await db.getFirstAsync(
      `SELECT 1 FROM entries e JOIN postings p ON p.entry=e.id
     WHERE e.kind='set' AND e.id>? AND p.person=? AND p.bucket IN (?,?) AND e.id NOT IN (SELECT entry FROM reversals)`,
      c.editId,
      owner,
      old.bucket,
      c.account,
    );
    if (set)
      throw new LedgerError(
        'A later balance adjustment covers this account. Only the date, category and description can be edited.',
      );
  }
  if (
    old.share !== null &&
    (await db.getFirstAsync(
      'SELECT 1 FROM participants p JOIN receipts r ON r.participant=p.id JOIN entries e ON e.id=r.entry WHERE p.bill=? AND e.day<? AND r.entry NOT IN (SELECT entry FROM reversals)',
      c.editId,
      occurrence(c.day),
    ))
  )
    throw new LedgerError('The bill cannot be dated after its payments.');
  const { description, category, day } = await details(db, c);
  await db.runAsync(
    'INSERT INTO edits(entry,previous,created) VALUES(?,?,?)',
    c.editId,
    JSON.stringify(old),
    Date.now(),
  );
  await db.runAsync(
    'UPDATE entries SET amount=?,day=?,description=?,category=? WHERE id=?',
    c.amount,
    day,
    description,
    category,
    c.editId,
  );
  await db.runAsync(
    'UPDATE postings SET bucket=?,delta=? WHERE entry=? AND leg=0',
    c.account,
    -c.amount,
    c.editId,
  );
}
export async function setReceiver(db: Database, r: Receiver | null) {
  if (r) paymentRequest(r.id, r.name, '1');
  await db.runAsync(
    'UPDATE preferences SET upi=?, payee=?',
    r?.id.trim() ?? null,
    r?.name.trim() ?? null,
  );
}
