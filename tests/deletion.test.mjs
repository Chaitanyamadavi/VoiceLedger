import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open, adapter } from './sqlite.mjs';
import { migrate } from '../src/database/migrations.ts';
import { spending } from '../src/ledger/spending.ts';
import { period } from '../src/utils/dates.ts';
import { parseIntent } from '../src/voice/intent.ts';
import { respond } from '../src/voice/conversation.ts';
import { deletionPrompt } from '../src/utils/deletion.ts';

const today = '2025-05-16';
const cash = { account: 'cash', owner: null, day: today };
const income = { ...cash, kind: 'income', amount: 100000 };
const petrol = { ...cash, kind: 'expense', amount: 20000, description: 'Petrol' };
const dinner = { ...petrol, description: 'Dinner', amount: 50000, day: '2025-05-15', account: 'online' };
async function seed(t) {
  const db = await open(t);
  await db.execute(income);
  await db.execute({ ...income, account: 'online' });
  const a = await db.execute(petrol);
  const b = await db.execute(dinner);
  return { db, a: a.latest.id, b: b.latest.id };
}
function totals(s) {
  return ['today', 'this week', 'this month'].map((k) => spending(s.expenses, period(k, today)).total);
}

test('delete any expense, refresh analytics, restore without extra postings, preserve audit cycles', async (t) => {
  const { db, a, b } = await seed(t);
  const s = await db.load();
  assert.deepEqual(totals(s), [20000, 70000, 70000]);
  const d = await db.deleteExpense(a, s.revision);
  assert.deepEqual(totals(d), [0, 50000, 50000]);
  assert.equal(d.people[0].cash, 100000);
  assert.equal(d.people[0].online, 50000);
  assert.equal(d.latest.id, b);
  assert.equal(d.deletedExpenses[0].id, a);
  assert.equal(d.history.find((e) => e.id === a).deletionRoot, a);
  await assert.rejects(db.deleteExpense(a, d.revision), /active expense/);
  await assert.rejects(db.deleteExpense(1, d.revision), /active expense/);
  await assert.rejects(db.execute({ ...petrol, editId: a }, d.revision));
  const back = await db.restoreExpense(a, d.revision);
  assert.deepEqual(totals(back), totals(s));
  assert.deepEqual(back.people, s.people);
  assert.ok(back.revision > d.revision);
  await assert.rejects(db.restoreExpense(a, back.revision));
  await assert.rejects(db.deleteExpense(a, s.revision));
  await db.deleteExpense(a, back.revision);
  assert.equal(db.sql.prepare('SELECT COUNT(*) n FROM expense_deletions').get().n, 2);
  assert.equal(db.sql.prepare('SELECT COUNT(*) n FROM postings').get().n, 4);
});

test('edited amount and account, entrusted balance, exact paise and older history pages', async (t) => {
  const { db, a } = await seed(t);
  const changed = await db.execute({ ...petrol, editId: a, amount: 12345, account: 'online' });
  const s = await db.deleteExpense(a, changed.revision);
  assert.equal(s.people[0].cash, 100000);
  assert.equal(s.people[0].online, 50000);
  await db.execute({ ...income, owner: 'Maya' });
  const held = { ...petrol, owner: 'Maya' };
  const entry = await db.execute(held);
  const id = entry.latest.id;
  await assert.rejects(db.execute({ ...petrol, editId: id }));
  await db.execute({ ...held, amount: 19999, editId: id });
  for (let i = 0; i < 42; i++) await db.execute({ ...income, amount: 1 });
  const current = await db.load();
  assert.ok(!current.history.some((e) => e.id === id));
  assert.equal(current.otherExpenses[0].id, id);
  const gone = await db.deleteExpense(id, current.revision);
  assert.equal(gone.people[1].cash, 100000);
  assert.deepEqual(gone.people[0], current.people[0]);
  assert.deepEqual(totals(gone), totals(current));
  assert.deepEqual((await db.restoreExpense(id, gone.revision)).people, current.people);
});

test('split deletion reverses only active linked receipts in their original accounts and restores dues', async (t) => {
  const db = await open(t);
  await db.execute(income);
  const s = await db.execute({ ...petrol, amount: 60001, participants: ['A', 'B'] });
  const id = s.latest.id;
  const receipt = { ...income, amount: 2000, settlement: s.bills[0].participants[0].id };
  const old = await db.execute(receipt);
  await db.undo(old.latest.id, old.revision);
  await db.execute({ ...receipt, amount: 10000 });
  const before = await db.execute({ ...receipt, account: 'online', amount: 5000 });
  assert.deepEqual(before.expenses[0].receipts, { cash: 10000, online: 5000 });
  assert.match(deletionPrompt(before.expenses[0], false), /₹600.01.*\n.*\n.*cash ₹100 · online ₹50/);
  const gone = await db.deleteExpense(id, before.revision);
  assert.equal(gone.bills.length, 0);
  assert.equal(gone.people[0].cash, 100000);
  assert.equal(gone.people[0].online, 0);
  assert.equal(gone.expenses.length, 0);
  assert.equal(gone.history.filter((e) => e.deletionRoot === id).length, 3);
  await assert.rejects(db.restoreExpense(before.latest.id, gone.revision));
  await assert.rejects(db.execute(receipt));
  const restored = await db.restoreExpense(id, gone.revision);
  assert.deepEqual(restored.bills, before.bills);
  assert.deepEqual(restored.people, before.people);
  assert.deepEqual(restored.history, before.history);
  assert.equal(restored.expenses[0].spent, 20001);
  assert.equal(restored.bills[0].participants[0].due, 5000);
});

test('insufficient funds, failures mid-deletion and duplicate confirmations leave no partial refunds', async (t) => {
  const db = await open(t);
  await db.execute(income);
  const bill = await db.execute({ ...petrol, participants: ['A'] });
  const id = bill.latest.id;
  await db.execute({
    ...income,
    account: 'online',
    settlement: bill.bills[0].participants[0].id,
    amount: 10000,
  });
  const spent = await db.execute({ ...petrol, account: 'online', amount: 9000 });
  await assert.rejects(db.deleteExpense(id, spent.revision), /Insufficient/);
  assert.deepEqual(await db.load(), spent);
  const s = await db.undo(spent.latest.id, spent.revision);
  db.sql.exec(
    "CREATE TRIGGER fail_delete AFTER INSERT ON reversals BEGIN SELECT RAISE(ABORT, 'interrupted'); END",
  );
  await assert.rejects(db.deleteExpense(id, s.revision), /interrupted/);
  assert.deepEqual(await db.load(), s);
  db.sql.exec('DROP TRIGGER fail_delete');
  const requests = await Promise.allSettled([
    db.deleteExpense(id, s.revision),
    db.deleteExpense(id, s.revision),
  ]);
  assert.equal(requests.filter((r) => r.status === 'fulfilled').length, 1);
  const empty = await db.execute({ ...petrol, amount: 100000 });
  await assert.rejects(db.restoreExpense(id, empty.revision), /Insufficient/);
  assert.deepEqual(await db.load(), empty);
});

test('v3 upgrade, SQLite restart, old and new backup import preserve deletion and restore safety', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voiceledger-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.db');
  const db = await open(t, path);
  await db.execute(income);
  const before = await db.execute(petrol);
  db.sql.exec('DROP TABLE expense_deletions; PRAGMA user_version=3');
  await migrate(adapter(db.sql));
  assert.deepEqual(await db.load(), before);
  const v3 = JSON.parse(await db.backup());
  delete v3.data.expense_deletions;
  v3.format = 'VoiceLedger/3';
  let hash = 2166136261;
  const bytes = JSON.stringify(v3.data);
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes.charCodeAt(i), 16777619);
  v3.checksum = hash >>> 0;
  const d = await db.deleteExpense(before.latest.id, before.revision);
  const backup = await db.backup();
  db.sql.close();
  const next = await open(t, path);
  assert.deepEqual(await next.load(), d);
  const legacy = await next.restore(JSON.stringify(v3), d.revision);
  assert.deepEqual(legacy.people, before.people);
  const reloaded = await next.restore(backup, legacy.revision);
  assert.deepEqual(reloaded.deletedExpenses, d.deletedExpenses);
  const restored = await next.restoreExpense(before.latest.id, reloaded.revision);
  assert.deepEqual(restored.people, before.people);
});

test('English, Hindi and Hinglish use the same exact filters and last logged expense', async (t) => {
  const { db, a, b } = await seed(t);
  const data = await db.execute(income);
  for (const [text, id] of [
    ["Delete today's ₹200 petrol expense.", a],
    ['Remove my last expense.', b],
    ["Cancel yesterday's ₹500 food expense.", b],
    ['Aaj ka petrol expense delete kar do.', a],
    ['Kal ka 500 rupaye wala kharcha hata do.', b],
    ['पिछला खर्च हटा दो।', b],
    ['आज का दो सौ रुपये का पेट्रोल खर्च हटा दो', a],
    ['आज का २०० नकद खर्च हटाओ', a],
    ['delete my cash expense for petrol today', a],
    ['delete last online expense', b],
  ]) {
    const result = await respond(text, {}, data, db, today);
    assert.equal(result.session.pending?.kind, 'deleteExpense', text);
    assert.equal(result.session.pending.id, id, text);
  }
  for (const text of [
    'delete all expenses',
    'delete cash and online expense',
    'don’t delete today’s expense',
    'do not delete petrol expense',
    'खर्च मत हटाओ',
    'delete expense 200 or 500',
    'delete tomorrow’s expense',
    'delete 200 online expense',
    'delete 200.01 petrol expense',
    'delete expense',
    'delete lunch expense',
  ]) {
    const result = await respond(text, {}, data, db, today);
    assert.ok(!result.session.pending, text);
  }
  assert.deepEqual(await db.load(), data);
  assert.equal(parseIntent('remove 30 from cash for tea', {}, data, today).command.kind, 'expense');
});

test('ambiguous voice matches require choice, then confirmation, support cancel and explicit undo', async (t) => {
  const { db, a } = await seed(t);
  const data = await db.execute({ ...petrol, account: 'online' });
  const say = async (s, ctx = {}) => respond(s, ctx, await db.load(), db, today);
  const matches = await say('Aaj ka petrol expense delete kar do');
  assert.equal(matches.session.selection.matches.length, 2);
  assert.equal((await say('yes', matches.session)).session.pending, undefined);
  assert.equal((await say('9', matches.session)).session.pending, undefined);
  const picked = await say('दूसरा', matches.session);
  assert.equal(picked.session.pending.id, a);
  assert.equal((await say('नहीं', picked.session)).session.pending, undefined);
  assert.deepEqual(await db.load(), data);
  const results = await Promise.allSettled(
    ['हाँ', 'Confirm'].map((input) => respond(input, picked.session, data, db, today)),
  );
  const saved = results.filter((r) => r.status === 'fulfilled');
  assert.equal(saved.length, 1);
  assert.equal((await db.load()).people[0].cash, 100000);
  await assert.rejects(say('first', matches.session), /changed/);
  const undo = await say('undo deletion', saved[0].value.session);
  assert.equal(undo.session.pending.id, a);
  await say('haan', undo.session);
  assert.deepEqual((await db.load()).people, data.people);
  assert.ok(!(await say('undo deletion')).session.pending);
});
