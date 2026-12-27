import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from '../src/database/migrations.ts';
import { adapter, open } from './sqlite.mjs';
import { summarize } from '../src/ledger/rules.ts';
import { parsePaise, rupees } from '../src/utils/money.ts';

const wallet = (kind, amount, account = 'cash', owner = null) => ({ kind, amount, account, owner });
const debt = (kind, amount) => ({ kind, amount, account: 'cash', person: 'A' });

test('parses and formats exact integer paise including Indian grouping', () => {
  for (const [input, expected] of [
    ['0', 0],
    ['0.01', 1],
    ['10.1', 1010],
    [' 001.03 ', 103],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ]) {
    assert.equal(parsePaise(input), expected);
  }
  assert.equal(rupees(123456701), '₹12,34,567.01');
  assert.equal(rupees(10), '₹0.10');
  assert.equal(rupees(0), '₹0');
  for (const value of ['-1', '1.000', '', '1.', '1e3', '1,234', 'NaN', '90071992547409.92']) {
    assert.throws(() => parsePaise(value));
  }
});

test('starts empty, set replaces the selected balance and records the difference', async (t) => {
  const { load, execute } = await open(t);
  const initial = await load();
  assert.equal(summarize(initial.people).total, 0);
  assert.deepEqual(initial.history, []);
  await execute(wallet('set', 1099));
  await execute(wallet('income', 1));
  await execute(wallet('expense', 200));
  const result = await execute(wallet('set', 450));
  assert.equal(result.people[0].cash, 450);
  assert.equal(result.history[0].delta, -450);
  assert.equal(result.history[0].kind, 'set');
  await assert.rejects(execute(wallet('set', 450)), /already/);
  assert.equal((await execute(wallet('set', 0))).people[0].cash, 0);
});

test('transfers and reassignments conserve holdings, keep accounts and people separate', async (t) => {
  const { execute } = await open(t);
  await execute(wallet('income', 12001));
  await execute(wallet('transfer', 8000));
  await execute({ ...wallet('assign', 7000, 'online'), to: '' });
  await execute({ ...wallet('assign', 3000, 'online', 'Somebody else'), to: "  O'Neil " });
  await execute(wallet('transfer', 1000, 'online', "o'neil"));
  const { people, history } = await execute({ ...wallet('assign', 500, 'cash', "O'Neil"), to: null });
  const summary = summarize(people);
  assert.equal(summary.total, 12001);
  assert.equal(summary.cash, 5001);
  assert.equal(summary.online, 7000);
  assert.equal(summary.personal.cash, 4501);
  assert.equal(summary.others.online, 6000);
  assert.equal(people.length, 3);
  assert.equal(people[1].name, 'somebody else');
  assert.equal(people[1].online, 4000);
  assert.equal(people[2].cash, 500);
  assert.equal(history.length, 6);
  assert.equal(history[0].otherName, 'You');
});

test('existing IOUs change no funds, new loans and partial settlements move personal funds once', async (t) => {
  const { execute, load } = await open(t);
  await execute({ kind: 'receivable', amount: 500, person: 'A' });
  const start = await execute({ kind: 'payable', amount: 100, person: 'A' });
  assert.equal(summarize(start.people).total, 0);
  await assert.rejects(execute(debt('lend', 10)), /Insufficient/);
  await execute(debt('borrow', 800));
  await execute(debt('lend', 700));
  await execute(debt('collect', 250));
  await execute(debt('repay', 300));
  await assert.rejects(execute(debt('collect', 951)), /exceeds/);
  await assert.rejects(execute(debt('repay', 601)), /exceeds/);
  const { people, history } = await load();
  assert.equal(summarize(people).total, 50);
  assert.equal(people[1].receivable, 950);
  assert.equal(people[1].payable, 600);
  assert.equal(history.length, 6);
});

test('invalid amounts, overdrafts, duplicate owners and aggregate overflow roll back', async (t) => {
  const { execute, load } = await open(t);
  const before = await execute(wallet('income', Number.MAX_SAFE_INTEGER));
  for (const command of [
    ...[0, 0.1, NaN, Infinity, -2, Number.MAX_SAFE_INTEGER + 1].map((n) => wallet('expense', n)),
    wallet('income', 1, 'online', 'New'),
    wallet('transfer', 1, 'online'),
    wallet('expense', 1, 'cash', 'New'),
    wallet('income', 1, 'invalid'),
    { ...wallet('assign', 1), to: null },
    { ...wallet('assign', 1), to: ' You ' },
  ])
    await assert.rejects(execute(command));
  assert.deepEqual(await load(), before);
});

test('a SQLite failure on the second leg leaves no owner, partial debit or entry', async (t) => {
  const { sql, execute, load } = await open(t);
  const before = await execute(wallet('income', 1000));
  sql.exec(`CREATE TRIGGER fail BEFORE INSERT ON postings WHEN NEW.leg=1
    BEGIN SELECT RAISE(ABORT, 'forced failure'); END`);
  await assert.rejects(execute({ ...wallet('assign', 500), to: 'New' }), /forced failure/);
  await assert.rejects(execute(wallet('transfer', 500)), /forced failure/);
  assert.deepEqual(await load(), before);
});

test('concurrent withdrawals serialize and a rejected write does not poison the queue', async (t) => {
  const { execute, load, loadMore } = await open(t);
  await execute(wallet('income', 100));
  const results = await Promise.allSettled(
    Array.from({ length: 60 }, () => execute(wallet('expense', 2))),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 50);
  const first = await load();
  assert.equal(first.people[0].cash, 0);
  assert.equal(first.history.length, 40);
  assert.equal(first.hasMore, true);
  assert.equal((await loadMore()).history.length, 51);
});

test('file-backed ledger, preferences and history survive closing and migrating again', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voiceledger-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.db');
  const first = await open(t, path);
  await first.execute({ ...wallet('income', 123, 'online', 'B'), note: "Test's note" });
  const before = await first.hideAmounts(true);
  first.sql.close();
  const reopened = await open(t, path);
  assert.deepEqual(await reopened.load(), before);
  assert.equal(reopened.sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(reopened.sql.prepare('PRAGMA foreign_key_check').all(), []);
});

test('a mixed ledger matches independent owner totals and stores only integer paise', async (t) => {
  const { execute, sql, load } = await open(t);
  await execute(wallet('set', 340005, 'cash'));
  await execute(wallet('set', 110000, 'online'));
  await execute(wallet('income', 701, 'cash', 'A'));
  await execute(wallet('income', 801, 'online', 'B'));
  await execute(wallet('expense', 1, 'online', 'B'));
  await execute(wallet('set', 1400, 'cash', 'A'));
  await execute(wallet('transfer', 99, 'cash', 'A'));
  await execute({ ...wallet('assign', 1001), to: 'B' });
  await execute({ ...wallet('assign', 101, 'cash', 'B'), to: 'A' });
  await execute(wallet('expense', 200, 'cash', 'A'));
  await execute({ ...debt('borrow', 500), account: 'online' });
  await execute({ ...debt('repay', 500), account: 'online' });
  const { people } = await load();
  assert.deepEqual(
    people.map((p) => [p.name, p.cash, p.online]),
    [
      ['You', 339004, 110000],
      ['A', 1202, 99],
      ['B', 900, 800],
    ],
  );
  assert.equal(summarize(people).total, 452005);
  assert.equal(
    sql.prepare("SELECT COUNT(*) AS n FROM entries WHERE typeof(amount) != 'integer'").get().n,
    0,
  );
  assert.equal(
    sql.prepare("SELECT COUNT(*) AS n FROM postings WHERE typeof(delta) != 'integer'").get().n,
    0,
  );
  assert.equal(
    sql
      .prepare(
        `SELECT COUNT(*) AS n FROM (
    SELECT entry FROM postings JOIN entries ON entries.id=entry
    WHERE kind IN ('transfer', 'assign') GROUP BY entry HAVING count(*) != 2 OR sum(delta) != 0
  )`,
      )
      .get().n,
    0,
  );
});

test('failed installation rolls back schema changes and never downgrades a newer ledger', async (t) => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const db = adapter(sql);
  sql.exec('CREATE TABLE entries (id INTEGER PRIMARY KEY)');
  await assert.rejects(migrate(db), /already exists/);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='people'").get().n, 0);
  assert.equal(sql.prepare('PRAGMA user_version').get().user_version, 0);
  sql.exec('DROP TABLE entries');
  await migrate(db);
  sql.exec('PRAGMA user_version = 4');
  await assert.rejects(migrate(db), /Unsupported/);
  assert.equal(sql.prepare('PRAGMA user_version').get().user_version, 4);
});

test('dashboard fixture keeps personal cash and bank funds separate from entrusted money', async (t) => {
  const { load, execute } = await open(t);
  assert.equal(summarize((await load()).people).total, 0);
  await execute(wallet('set', 540000));
  await execute(wallet('set', 899100, 'online'));
  const snapshot = await execute({ ...wallet('assign', 700000, 'online'), to: 'Rahul' });
  const { personal, others, total, cash, online } = summarize(snapshot.people);
  assert.deepEqual([cash, online, total], [540000, 899100, 1439100]);
  assert.deepEqual(
    [personal.cash, personal.online, personal.cash + personal.online],
    [540000, 199100, 739100],
  );
  assert.deepEqual([others.cash, others.online], [0, 700000]);
  assert.equal(snapshot.people.find((p) => p.name === 'Rahul').online, 700000);
  assert.equal(snapshot.history.length, 3);
});

test('version 1 migration preserves postings, original identities and visibility', async (t) => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const db = adapter(sql);
  await db.execAsync(`
 CREATE TABLE people(id INTEGER PRIMARY KEY, name TEXT, name_key TEXT UNIQUE);
 INSERT INTO people VALUES(1, 'You', 'you'),(2, 'Somebody else', 'somebody else');
 CREATE TABLE preferences(hidden INTEGER);
 INSERT INTO preferences VALUES(1);
 CREATE TABLE entries(id INTEGER PRIMARY KEY,kind TEXT,amount INTEGER,note TEXT,created INTEGER);
 INSERT INTO entries VALUES(1,'set',250,'',1),(2,'assign',200,'',2);
 CREATE TABLE postings(entry INTEGER,leg INTEGER,person INTEGER,bucket TEXT,delta INTEGER);
 INSERT INTO postings VALUES(1,0,1,'cash',250),(2,0,1,'cash',-200),(2,1,2,'cash',200);
 CREATE VIEW balances AS SELECT id FROM people;
 PRAGMA user_version=1;`);
  await migrate(db);
  await migrate(db);
  assert.deepEqual(
    (await db.getAllAsync('SELECT * FROM balances ORDER BY id')).map((p) => [p.name, p.cash]),
    [
      ['You', 50],
      ['somebody else', 200],
    ],
  );
  assert.equal((await db.getFirstAsync('SELECT hidden FROM preferences')).hidden, 1);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 3);
});

test('failed undo rolls back every change, successful undo restores the prior set balance', async (t) => {
  const db = await open(t);
  await db.execute(wallet('set', 9900));
  const state = await db.execute(wallet('set', 800));
  await assert.rejects(db.undo(state.latest.id - 1, state.revision), /no longer/);
  db.sql.exec(
    "CREATE TRIGGER fail_undo AFTER INSERT ON reversals BEGIN SELECT RAISE(ABORT, 'injected failure'); END",
  );
  await assert.rejects(db.undo(state.latest.id, state.revision), /injected failure/);
  assert.deepEqual(await db.load(), state);
  db.sql.exec('DROP TRIGGER fail_undo');
  assert.equal((await db.undo(state.latest.id, state.revision)).people[0].cash, 9900);
});
