import type { SQLiteDatabase } from 'expo-sqlite';

export type Database = Pick<
  SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync' | 'withTransactionAsync'
>;

const initialSchema = `
  CREATE TABLE people (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT UNIQUE NOT NULL
  );
  INSERT INTO people VALUES (1, 'You', 'you');

  CREATE TABLE entries (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK(kind IN ('income','expense','set','transfer','assign',
      'receivable','payable','lend','borrow','collect','repay')),
    amount INTEGER NOT NULL CHECK(typeof(amount) = 'integer' AND amount BETWEEN 0 AND 9007199254740991),
    note TEXT NOT NULL,
    created INTEGER NOT NULL
  );
  CREATE TABLE postings (
    entry INTEGER NOT NULL REFERENCES entries(id),
    leg INTEGER NOT NULL CHECK(leg IN (0,1)),
    person INTEGER NOT NULL REFERENCES people(id),
    bucket TEXT NOT NULL CHECK(bucket IN ('cash','online','receivable','payable')),
    delta INTEGER NOT NULL CHECK(typeof(delta) = 'integer' AND delta != 0
      AND delta BETWEEN -9007199254740991 AND 9007199254740991),
    PRIMARY KEY (entry, leg)
  );
  CREATE INDEX by_person ON postings(person, entry);
  CREATE VIEW balances AS
    SELECT p.id, p.name,
      SUM(CASE WHEN bucket='cash' THEN delta ELSE 0 END) AS cash,
      SUM(CASE WHEN bucket='online' THEN delta ELSE 0 END) AS online,
      SUM(CASE WHEN bucket='receivable' THEN delta ELSE 0 END) AS receivable,
      SUM(CASE WHEN bucket='payable' THEN delta ELSE 0 END) AS payable
    FROM people p LEFT JOIN postings ON person=p.id GROUP BY p.id;

  CREATE TABLE preferences (hidden INTEGER NOT NULL CHECK(hidden IN (0,1)));
  INSERT INTO preferences VALUES (0);
  PRAGMA user_version = 1;
`;

// Keep the original entries intact. Reversing an entry excludes all its legs together.
const versionTwo = `
  ALTER TABLE preferences ADD COLUMN dashboard TEXT;
  CREATE TABLE reversals (
    entry INTEGER PRIMARY KEY REFERENCES entries(id),
    created INTEGER NOT NULL
  );
  UPDATE people SET name='somebody else' WHERE name_key='somebody else';
  DROP VIEW balances;
  CREATE VIEW balances AS
    SELECT p.id, p.name,
      SUM(CASE WHEN bucket='cash' THEN delta ELSE 0 END) AS cash,
      SUM(CASE WHEN bucket='online' THEN delta ELSE 0 END) AS online,
      SUM(CASE WHEN bucket='receivable' THEN delta ELSE 0 END) AS receivable,
      SUM(CASE WHEN bucket='payable' THEN delta ELSE 0 END) AS payable
    FROM people p LEFT JOIN postings ON person=p.id AND NOT EXISTS (SELECT 1 FROM reversals r WHERE r.entry=postings.entry) GROUP BY p.id;

  PRAGMA user_version = 2;
`;

export async function migrate(db: Database) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!row || row.user_version > 2) throw new Error('Unsupported ledger version');
    if (row.user_version === 0) await db.execAsync(initialSchema);
    if (row.user_version < 2) await db.execAsync(versionTwo);
  });
}
