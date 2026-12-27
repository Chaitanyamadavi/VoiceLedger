import { deleteExpense, restoreExpense } from '../repositories/deletions.ts';
import { editExpense, receipt, setReceiver } from '../repositories/expenses.ts';
import { exportData, importData } from '../repositories/backup.ts';
import type { Receiver, Command, Snapshot } from '../types/ledger.ts';
import type { LayoutChange } from '../ledger/dashboard.ts';
import type { Database } from '../database/migrations.ts';
import { plan, summarize, outstanding } from '../ledger/rules.ts';
import {
  editDashboard,
  requireRevision,
  reverseLatest,
  append,
  readSnapshot,
  resolveOwner,
  setHidden,
} from '../repositories/ledger.ts';
import { LedgerError } from '../utils/money.ts';

const PAGE = 40;

// One instance owns the connection. Queue reads too: expo-sqlite joins any
// statement on this connection to the active withTransactionAsync callback.
export function createLedger(db: Database) {
  let queue = Promise.resolve();
  let limit = PAGE;

  function run(change?: () => Promise<void>): Promise<Snapshot> {
    const task = queue.then(async () => {
      let snapshot: Snapshot;
      await db.withTransactionAsync(async () => {
        await change?.();
        snapshot = await readSnapshot(db, limit);
        // Reject unsafe aggregates and overdrafts before COMMIT.
        if (snapshot.people.some((p) => p.cash < 0 || p.online < 0)) {
          throw new LedgerError('Insufficient funds in your selected account.');
        }
        const { others } = summarize(snapshot.people);
        outstanding(snapshot.bills, others.receivable);
      });
      return snapshot!;
    });
    queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  return {
    configure: (receiver: Receiver | null) => run(() => setReceiver(db, receiver)),
    backup: () => {
      const task = queue.then(() => exportData(db));
      queue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
    restore: (json: string, expected: number) =>
      run(async () => {
        await requireRevision(db, expected);
        await importData(db, json, expected);
      }),
    load: () => run(),
    loadMore: () =>
      run(async () => {
        limit += PAGE;
      }),
    hideAmounts: (hidden: boolean) => run(() => setHidden(db, hidden)),
    dashboard: (change: LayoutChange) => run(() => editDashboard(db, change)),
    deleteExpense: (id: number, expected: number) =>
      run(async () => {
        await requireRevision(db, expected);
        await deleteExpense(db, id);
      }),
    restoreExpense: (id: number, expected: number) =>
      run(async () => {
        await requireRevision(db, expected);
        await restoreExpense(db, id);
      }),
    undo: (entryId: number, expected: number) =>
      run(async () => {
        await requireRevision(db, expected);
        await reverseLatest(db, entryId);
      }),
    execute: (command: Command, expected?: number) =>
      run(async () => {
        if (expected !== undefined) await requireRevision(db, expected);
        if (command.editId !== undefined) {
          if (command.settlement !== undefined || command.participants)
            throw new LedgerError('Edit one expense at a time.');
          return editExpense(db, command);
        }
        if (command.settlement !== undefined) command = await receipt(db, command);
        const primary = await resolveOwner(db, 'owner' in command ? command.owner : command.person);
        const other = command.kind === 'assign' ? await resolveOwner(db, command.to) : undefined;
        const postings = plan(command, primary, other);
        await append(db, command, postings);
      }),
  };
}
