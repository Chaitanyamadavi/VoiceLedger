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

const versionThree = `
 ALTER TABLE entries ADD COLUMN day TEXT NOT NULL DEFAULT '';
 ALTER TABLE entries ADD COLUMN description TEXT NOT NULL DEFAULT '';
 ALTER TABLE entries ADD COLUMN category TEXT NOT NULL DEFAULT '';
 UPDATE entries SET day=strftime('%Y-%m-%d',created/1000,'unixepoch','localtime'),
   description=CASE WHEN trim(note)<>'' THEN trim(note) WHEN kind='expense' THEN 'Expense' ELSE '' END,
   category=CASE WHEN kind='expense' THEN 'Other' ELSE '' END;
 CREATE INDEX entries_day ON entries(day,kind);
 CREATE TABLE category_rules (keyword TEXT PRIMARY KEY NOT NULL, category TEXT NOT NULL);
 CREATE TABLE edits (id INTEGER PRIMARY KEY,entry INTEGER NOT NULL REFERENCES entries(id),previous TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE bills(entry INTEGER PRIMARY KEY REFERENCES entries(id), share INTEGER NOT NULL CHECK(typeof(share)='integer' AND share>0));
 CREATE TABLE participants(id INTEGER PRIMARY KEY,bill INTEGER NOT NULL REFERENCES bills(entry),person INTEGER NOT NULL REFERENCES people(id),
  amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>0), UNIQUE(bill,person));
 CREATE TABLE receipts(entry INTEGER PRIMARY KEY REFERENCES entries(id),participant INTEGER NOT NULL REFERENCES participants(id));
 CREATE INDEX receipts_participant ON receipts(participant);
 CREATE VIEW dues AS SELECT m.*, p.name, m.amount-COALESCE((
    SELECT SUM(e.amount) FROM receipts r JOIN entries e ON e.id=r.entry
    WHERE r.participant=m.id AND NOT EXISTS(SELECT 1 FROM reversals x WHERE x.entry=r.entry)),0) AS due
   FROM participants m JOIN people p ON m.person=p.id WHERE NOT EXISTS(SELECT 1 FROM reversals x WHERE x.entry=m.bill);
 ALTER TABLE preferences ADD COLUMN upi TEXT;
 ALTER TABLE preferences ADD COLUMN payee TEXT;
 ALTER TABLE preferences ADD COLUMN epoch INTEGER NOT NULL DEFAULT 0;
 PRAGMA user_version = 3;
`;

// Preserve every deletion cycle and precisely which receipts were active.
const versionFour = `
 CREATE TABLE expense_deletions (
   id INTEGER PRIMARY KEY,
   root INTEGER NOT NULL REFERENCES entries(id),
   entry INTEGER NOT NULL REFERENCES entries(id),
   created INTEGER NOT NULL,
   restored INTEGER NOT NULL DEFAULT 0
 );
 CREATE UNIQUE INDEX one_open_deletion ON expense_deletions(entry) WHERE restored=0;
 CREATE INDEX deletion_group ON expense_deletions(root,restored);
 PRAGMA user_version = 4;
`;

export async function migrate(db: Database) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!row || row.user_version > 4) throw new Error('Unsupported ledger version');
    if (row.user_version === 0) await db.execAsync(initialSchema);
    if (row.user_version < 2) await db.execAsync(versionTwo);
    if (row.user_version < 3) await db.execAsync(versionThree);
    if (row.user_version < 4) await db.execAsync(versionFour);
  });
}
