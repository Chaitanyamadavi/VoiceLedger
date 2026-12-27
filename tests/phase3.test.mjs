import { outstanding } from '../src/ledger/rules.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { open, adapter } from './sqlite.mjs';
import { migrate } from '../src/database/migrations.ts';
import { createLedger } from '../src/services/ledger.ts';
import { spending, categoryFor } from '../src/ledger/spending.ts';
import { calendarDays, localDay, monthStart, offsetDay, period, validDay } from '../src/utils/dates.ts';
import { extractDay } from '../src/voice/entities.ts';
import { parseIntent } from '../src/voice/intent.ts';
import { respond } from '../src/voice/conversation.ts';
import { allocation } from '../src/repositories/expenses.ts';
import { paymentRequest, qrRows } from '../src/utils/tools.ts';
import { decimalInput } from '../src/utils/money.ts';

const base = { account: 'online', owner: null };
const expense = { ...base, kind: 'expense', description: 'Petrol', amount: 20000 };
const bill = {
  ...expense,
  description: 'Dinner',
  amount: 120000,
  participants: ['Rahul', 'Tina', 'Kai'],
};
const income = { ...base, kind: 'income', amount: 200000 };
async function funded(t) {
  const db = await open(t);
  await db.execute(income);
  return db;
}

test('real v2 schema retains notes, dates, balances, preferences and reversals', async (t) => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const db = adapter(sql);
  const source = readFileSync(new URL('../src/database/migrations.ts', import.meta.url), 'utf8');
  for (const name of ['initialSchema', 'versionTwo']) {
    const sqlText = source.split('const ' + name + ' = ')[1].split(String.fromCharCode(96))[1];
    await db.execAsync(sqlText);
  }
  sql.exec(
    "INSERT INTO entries VALUES(1,'income',7000,'',1),(2,'expense',4000,'old note',2),(3,'expense',1000,'',3); INSERT INTO postings VALUES(1,0,1,'cash',7000),(2,0,1,'cash',-4000),(3,0,1,'cash',-1000); INSERT INTO reversals VALUES(3,4);UPDATE preferences SET hidden=1;",
  );
  await migrate(db);
  await migrate(db);
  const data = await createLedger(db).load();
  assert.equal(data.people[0].cash, 3000);
  assert.equal(data.hidden, true);
  assert.equal(data.expenses.length, 1);
  assert.deepEqual(
    [
      data.expenses[0].day,
      data.expenses[0].description,
      data.expenses[0].category,
      data.expenses[0].created,
    ],
    [localDay(new Date(2)), 'old note', 'Other', 2],
  );
  assert.equal(data.history.length, 3);
});

test('local dates, leap years, Monday grids, month and year transitions', () => {
  assert.equal(monthStart('2024-02-29', 12), '2025-02-01');
  assert.equal(monthStart('2025-01-31', -1), '2024-12-01');
  assert.equal(calendarDays('2024-02-29').length, 42);
  assert.equal(calendarDays('2024-02-29')[0], '2024-01-29');
  assert.equal(validDay('2023-02-29'), false);
  assert.deepEqual(period('last month', '2024-03-31'), { start: '2024-02-01', end: '2024-02-29' });
  assert.equal(period('this week', '2026-01-01').start, '2025-12-29');
  for (const [text, day] of [
    ['last friday', '2025-12-26'],
    ['24th december', '2025-12-24'],
    ['yesterday', '2025-12-31'],
    ['two days ago', '2025-12-30'],
    ['day before yesterday', '2025-12-30'],
  ])
    assert.equal(extractDay(text, '2026-01-01').day, day);
  for (const text of ['1/2', 'tomorrow', 'friday', '45th march', '2025-02-30', 'today yesterday'])
    assert.equal(extractDay(text).ambiguous, true, text);
});

test('personal spending excludes debts, ownership, set, transfers, reversals and other owners', async (t) => {
  const db = await funded(t);
  for (const c of [
    { ...base, kind: 'transfer', amount: 50000 },
    { ...base, kind: 'assign', to: 'A', amount: 40000 },
    { ...expense, owner: 'A' },
    { kind: 'borrow', account: 'cash', person: 'B', amount: 10000 },
    { kind: 'repay', account: 'cash', person: 'B', amount: 10000 },
    { ...base, kind: 'set', amount: 90000 },
    expense,
    { ...expense, amount: 9000, day: offsetDay(localDay(), -1), account: 'cash', description: 'Dinner' },
    { ...expense, amount: 3000 },
    expense,
  ])
    await db.execute(c);
  const d = await db.load();
  const state = await db.undo(d.latest.id, d.revision);
  const all = spending(state.expenses, period('all'));
  assert.deepEqual([all.total, all.cash, all.online, all.items.length], [32000, 9000, 23000, 3]);
  assert.equal(all.days.get(localDay()), 23000);
  assert.equal(all.frequent[0].name, 'Transport');
  assert.equal(spending(state.expenses, { ...period('all'), term: 'food' }).total, 9000);
  assert.equal(spending(state.expenses, { ...period('today'), account: 'cash' }).total, 0);
  assert.throws(() => spending([], { start: '2020-10-03', end: '2020-10-02' }));
});
test('all records contribute beyond the first page, edits are atomic and persist custom mappings', async (t) => {
  const db = await funded(t);
  for (let i = 0; i < 44; i++) await db.execute({ ...expense, amount: 50 });
  const data = await db.load();
  assert.equal(data.history.length, 40);
  assert.equal(data.expenses.length, 44);
  const id = data.latest.id;
  const updated = await db.execute(
    {
      ...expense,
      editId: id,
      amount: 2500,
      category: 'Commute',
      remember: true,
      day: offsetDay(localDay(), -1),
    },
    data.revision,
  );
  assert.equal(updated.people[0].online, 200000 - 43 * 50 - 2500);
  assert.equal(updated.history[0].category, 'Commute');
  assert.equal(updated.history[0].created, data.latest.created);
  assert.equal((await db.execute(expense)).latest.category, 'Commute');
  const before = await db.load();
  await assert.rejects(
    db.execute({ ...expense, editId: id, amount: 999999, remember: true, category: 'Bad' }),
  );
  assert.deepEqual(await db.load(), before);
  await db.execute({ ...base, kind: 'set', amount: 50 });
  await assert.rejects(db.execute({ ...expense, editId: id }), /adjustment/);
  assert.equal(categoryFor('Fine ceramics'), 'Other');
});
test('split payment lifecycle, partial request, exact QR, overpayment, duplicate confirmation and undo', async (t) => {
  const db = await funded(t);
  const s = await db.execute(bill);
  assert.equal(s.people[0].online, 80000);
  assert.equal(s.expenses[0].spent, 30000);
  assert.deepEqual(
    s.bills[0].participants.map((p) => p.due),
    [30000, 30000, 30000],
  );
  const ask = async (text, session = {}) => respond(text, session, await db.load(), db);
  const first = await ask("Generate Rahul's payment QR.");
  assert.equal(first.request, 30000);
  assert.equal(first.participant, s.bills[0].participants[0].id);
  assert.deepEqual(await db.load(), s);
  const payment = { ...income, amount: 11111, settlement: first.participant };
  const results = await Promise.allSettled([
    db.execute(payment, s.revision),
    db.execute(payment, s.revision),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const q = await ask("Generate a QR for Rahul's remaining share.");
  assert.equal(q.request, 18889);
  const req = paymentRequest(
    'example@upi',
    'Test Receiver',
    decimalInput(q.request),
    'Split 2 · Rahul · Dinner',
  );
  const params = new URL(req.uri).searchParams;
  assert.deepEqual(Object.fromEntries(params), {
    pa: 'example@upi',
    pn: 'Test Receiver',
    am: '188.89',
    cu: 'INR',
    tn: 'Split 2 · Rahul · Dinner',
  });
  assert.ok(qrRows(req.uri).runs.length > 50);
  await assert.rejects(db.execute({ ...payment, amount: 18890 }));
  const preview = await ask("Mark Rahul's split as settled.");
  assert.equal(preview.session.followUp.field, 'account');
  const final = await ask('cash', preview.session);
  await ask('yes', final.session);
  const paid = await db.load();
  assert.equal(paid.people[0].cash, 18889);
  assert.equal(paid.people[0].online, 91111);
  assert.equal(paid.expenses.length, 1);
  assert.equal((await ask("QR for Rahul's share")).request, undefined);
  assert.doesNotMatch((await ask('Show everyone who owes me money.')).message, /Rahul/);
  for (let i = 0; i < 3; i++) {
    const d = await db.load();
    await db.undo(d.latest.id, d.revision);
  }
  const end = await db.load();
  assert.equal(end.bills.length, 0);
  assert.equal(end.people[0].online, 200000);
  assert.equal(end.people[0].cash, 0);
});
test('rounding conserves paise, ambiguous people and invalid splits never mutate balances', async (t) => {
  const db = await funded(t);
  const split = allocation(10002, ['A', 'B', 'C']);
  assert.deepEqual([split.share, ...split.participants.map((p) => p.amount)], [2501, 2501, 2500, 2500]);
  const start = await db.load();
  await assert.rejects(db.execute({ ...bill, participants: ['A', 'a'] }));
  await assert.rejects(db.execute({ ...bill, participants: ['You'] }));
  assert.deepEqual(await db.load(), start);
  await db.execute({ ...bill, amount: 202 });
  const d = await db.execute({ ...bill, amount: 202 });
  assert.equal(parseIntent("Generate Rahul's payment QR", {}, d).type, 'ask');
  await assert.rejects(db.execute({ ...expense, editId: d.latest.id }), /Split/);
});
test('backup round trip restores relationships, edits, settings and invalidates pending commands', async (t) => {
  const db = await funded(t);
  await db.configure({ id: 'example@upi', name: 'Test Receiver' });
  await db.execute(bill);
  await db.execute({ ...income, amount: 5, settlement: 1 });
  const d = await db.execute(expense);
  const before = await db.execute({
    ...expense,
    editId: d.latest.id,
    description: 'Gas',
    remember: true,
    category: 'Commute',
  });
  const raw = await db.backup();
  await db.execute(income);
  const newer = await db.load();
  await assert.rejects(db.restore(raw.replace('Gas', 'Bus'), newer.revision));
  await assert.rejects(db.restore(raw, before.revision));
  db.sql.exec(
    "CREATE TRIGGER fail_import BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'failure'); END",
  );
  await assert.rejects(db.restore(raw, newer.revision));
  assert.deepEqual(await db.load(), newer);
  db.sql.exec('DROP TRIGGER fail_import');
  const restored = await db.restore(raw, newer.revision);
  assert.deepEqual({ ...restored, revision: before.revision }, before);
  assert.ok(restored.revision > newer.revision);
  await assert.rejects(db.execute(expense, newer.revision));
});
test('voice corrections, dates, categories and analytics use the same data', async (t) => {
  const db = await funded(t);
  let session = {};
  async function say(input) {
    const reply = await respond(input, session, await db.load(), db);
    session = reply.session;
    return reply.message;
  }
  await say('Deduct 200 for petrol from online.');
  for (const command of [
    'Actually, make it 250.',
    'description to Red roses',
    'category to Gifts',
    'date to yesterday',
  ])
    await say(command);
  assert.equal((await db.load()).expenses.length, 0);
  await say('confirm');
  const d = await db.load();
  assert.equal(d.latest.category, 'Gifts');
  assert.equal(d.latest.amount, 25000);
  assert.equal(parseIntent('I paid 30 for red roses online', {}, d).command.category, 'Gifts');
  assert.match(await say("Show yesterday's expenses."), /Red roses ₹250/);
  await say('Categorize last expense as Shopping');
  await say('yes');
  assert.equal((await db.load()).latest.category, 'Shopping');
  await say('I spent 50 on lunch cash on 03/04');
  await say('two days ago');
  assert.equal(session.pending.command.day, offsetDay(localDay(), -2));
  await say('cancel');
  await say('I paid ₹1,200 for dinner. Split it between four people, including me.');
  await say('online');
  await say('Names to Rahul, Tina, Kai');
  assert.deepEqual(session.pending.command.participants, bill.participants);
  await say('yes');
  assert.match(await say('How much did I spend today?'), /₹300/);
  await say('Rahul returned his share online.');
  await say('yes');
  assert.equal((await db.load()).bills[0].participants[0].due, 0);
  assert.match(await say('How much did I spend today?'), /₹300/);
});

test('People and the assistant combine split dues with other debts without changing holdings', async (t) => {
  const db = await funded(t);
  await db.execute(bill);
  await db.execute({ kind: 'receivable', person: 'Rahul', amount: 2000 });
  const d = await db.execute({ ...income, amount: 30000, settlement: 2 });
  const due = outstanding(d.bills, 2000);
  assert.equal(due.receivable, 62000);
  assert.equal(due.splitTotal, 60000);
  assert.equal(due.byName.get('Rahul'), 30000);
  assert.equal(d.people[0].online, 110000);
  const answer = await respond('Show everyone who owes me money.', {}, d, db);
  assert.match(answer.message, /Rahul ₹320/);
  assert.doesNotMatch(answer.message, /Tina/);
  assert.match(answer.message, /Kai ₹300/);
});
