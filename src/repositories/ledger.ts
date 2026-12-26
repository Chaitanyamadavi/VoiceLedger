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
  const entry = await db.runAsync(
    'INSERT INTO entries(kind, amount, note, created) VALUES (?, ?, ?, ?)',
    command.kind,
    command.amount,
    note,
    Date.now(),
  );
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
    SELECT e.*, r.created AS undone, p.name, a.bucket, a.delta, q.name AS otherName, b.bucket AS otherBucket
    FROM entries e
    JOIN postings a ON a.entry=e.id AND a.leg=0
    JOIN people p ON p.id=a.person
    LEFT JOIN postings b ON b.entry=e.id AND b.leg=1
    LEFT JOIN people q ON q.id=b.person
    LEFT JOIN reversals r ON r.entry=e.id`;

// Entries and reversals are append-only. This version never regresses after undo.
async function revision(db: Database) {
  const result = await db.getFirstAsync<{ version: number }>(
    'SELECT (SELECT count(*) FROM entries) + (SELECT count(*) FROM reversals) AS version',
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
  const row = await db.getFirstAsync<{ hidden: number; dashboard: string | null }>(
    'SELECT * FROM preferences',
  );
  return { hidden: !!row?.hidden, layout: row?.dashboard ? JSON.parse(row.dashboard) : defaultLayout() };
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
  return {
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
