import type { Database } from '../database/migrations.ts';
import { LedgerError } from '../utils/money.ts';

// Called inside the serialized ledger transaction after checking its revision.
// No new money is posted. The balances and dues views ignore reversed entries.
export async function deleteExpense(db: Database, id: number) {
  const now = Date.now();
  const root = await db.runAsync(
    `
    INSERT INTO expense_deletions(root,entry,created)
    SELECT id,id,? FROM entries WHERE id=? AND kind='expense'
    AND NOT EXISTS (SELECT 1 FROM reversals WHERE entry=entries.id)`,
    now,
    id,
  );
  if (!root.changes) throw new LedgerError('Select an active expense.');
  await db.runAsync(
    `
    INSERT INTO expense_deletions(root,entry,created)
    SELECT m.bill,r.entry,? FROM participants m JOIN receipts r ON r.participant=m.id
    WHERE m.bill=? AND NOT EXISTS (SELECT 1 FROM reversals WHERE entry=r.entry)`,
    now,
    id,
  );
  await db.runAsync(
    `
    INSERT INTO reversals(entry,created)
    SELECT entry,created FROM expense_deletions WHERE root=? AND restored=0`,
    id,
  );
}

export async function restoreExpense(db: Database, id: number) {
  const removed = await db.runAsync(
    `
    DELETE FROM reversals WHERE entry IN
    (SELECT entry FROM expense_deletions WHERE root=? AND restored=0)`,
    id,
  );
  const restored = await db.runAsync(
    `
    UPDATE expense_deletions SET restored=? WHERE root=? AND restored=0`,
    Date.now(),
    id,
  );
  if (!restored.changes || removed.changes !== restored.changes)
    throw new LedgerError('This deletion can no longer be undone.');
}
