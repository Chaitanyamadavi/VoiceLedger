import type { Database } from '../database/migrations.ts';
import { plan, summarize } from '../ledger/rules.ts';
import { append, readSnapshot, resolveOwner, setHidden } from '../repositories/ledger.ts';
import type { Command, Snapshot } from '../types/ledger.ts';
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
        summarize(snapshot.people);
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
    load: () => run(),
    loadMore: () =>
      run(async () => {
        limit += PAGE;
      }),
    hideAmounts: (hidden: boolean) => run(() => setHidden(db, hidden)),
    execute: (command: Command) =>
      run(async () => {
        const primary = await resolveOwner(db, 'owner' in command ? command.owner : command.person);
        const other = command.kind === 'assign' ? await resolveOwner(db, command.to) : undefined;
        const postings = plan(command, primary, other);
        await append(db, command, postings);
      }),
  };
}
