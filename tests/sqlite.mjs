import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/database/migrations.ts';
import { createLedger } from '../src/services/ledger.ts';

// Exercise the production queries and migrations against SQLite, without a device.
export function adapter(sql) {
  return {
    async execAsync(query) {
      sql.exec(query);
    },
    async runAsync(query, ...params) {
      const { lastInsertRowid, changes } = sql.prepare(query).run(...params);
      return { lastInsertRowId: lastInsertRowid, changes };
    },
    async getFirstAsync(query, ...params) {
      return sql.prepare(query).get(...params);
    },
    async getAllAsync(query, ...params) {
      return sql.prepare(query).all(...params);
    },
    async withTransactionAsync(work) {
      sql.exec('BEGIN');
      try {
        await work();
        sql.exec('COMMIT');
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export async function open(t, path = ':memory:') {
  const sql = new DatabaseSync(path);
  t.after(() => {
    if (sql.isOpen) sql.close();
  });
  const db = adapter(sql);
  await migrate(db);
  return { ...createLedger(db), sql };
}
