import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from './sqlite.mjs';
import { respond } from '../src/voice/conversation.ts';
import { parseIntent } from '../src/voice/intent.ts';
import { amountIn } from '../src/voice/numbers.ts';
import { createRecognizer } from '../src/voice/recognition.ts';
import { summarize } from '../src/ledger/rules.ts';

async function chat(t) {
  const db = await open(t);
  let session = {};
  async function say(text) {
    const result = await respond(text, session, await db.load(), db);
    session = result.session;
    return result;
  }
  async function save(text) {
    const before = await db.load();
    const preview = await say(text);
    assert.ok(preview.session.pending, preview.message);
    assert.deepEqual(await db.load(), before);
    return say('Confirm');
  }
  return { db, say, save };
}

test('Indian currency grouping, spoken numbers and paise stay exact', () => {
  for (const [input, expected] of [
    ['₹1,23,456.78', 12345678],
    [
      'one lakh twenty three thousand four hundred and fifty six rupees and seventy eight paise',
      12345678,
    ],
    ['fifty paise', 50],
    ['1.25 lakh', 12500000],
    ['2 crores', 2000000000],
    ['two hundred and five', 20500],
    ['ninety-nine rupees and one paisa', 9901],
    ['1,200 rupees', 120000],
    ['0.01', 1],
  ])
    assert.equal(amountIn(input), expected, input);
  for (const bad of [
    '1,20,4',
    '500 or 600',
    '10.444',
    '-50',
    'minus 16',
    '5 and 6',
    'one two',
    '2.5.4',
    '10 rupees and 105 paise',
    '90071992547409.92',
  ])
    assert.throws(() => amountIn(bad), bad);
});

test('the sample conversation resolves that, actually mine, Rahul, his share and him', async (t) => {
  const { say, save, db } = await chat(t);
  await save('I have 5,400 rupees in my purse.');
  await save('I currently have 8,991 rupees in my bank account.');
  const outcome = await save('Out of that, 7,000 belongs to Rahul.');
  assert.match(outcome.message, /1,991.*7,000/);
  assert.equal(summarize((await db.load()).people).total, 1439100);
  assert.match((await say('How much money is actually mine?')).message, /5,400.*1,991.*7,391/);
  assert.match((await say("How much of Rahul's money do I have?")).message, /cash ₹0.*online ₹7,000/);
  assert.match((await say('Rahul sent me another 500 rupees online.')).message, /income.*repayment/);
  await save('hold for them');
  await save('I spent 200 rupees in cash.');
  await save('I returned 1,000 rupees to him online.');
  const state = await db.load();
  assert.equal(state.people[1].online, 650000);
  assert.equal(state.people[0].cash, 520000);
  assert.equal(state.people[0].online, 199100);
  assert.match(
    (await say('Split 1,200 rupees between four people, including me.')).message,
    /4 people pay ₹300/,
  );
  assert.equal((await say("Generate a UPI QR for Rahul's share.")).request, 30000);
  assert.equal((await say('QR for his share')).request, 30000);
  assert.deepEqual(await db.load(), state);
  await save('Undo my last transaction.');
  assert.equal((await db.load()).people[1].online, 750000);
});

test('unnamed owner, remaining amount, contextual limits and account clarification', async (t) => {
  const { db, say, save } = await chat(t);
  await save('I have ₹500 online');
  await save('Out of that 100 belongs to somebody else');
  await save('Assign the remaining amount to Rahul');
  const { people } = await db.load();
  assert.deepEqual(
    people.map((p) => [p.name, p.online]),
    [
      ['You', 0],
      ['somebody else', 10000],
      ['Rahul', 40000],
    ],
  );
  assert.match((await say('I spent 20')).message, /cash or online/);
  assert.ok((await say('cash')).session.pending);
  await say('cancel');
  await say('confirm');
  assert.equal((await db.load()).history.length, 3);
  await save('I received 50 cash');
  assert.match((await say('Out of that 70 belongs to Maya')).message, /more than/);
});

test('income, transfers, existing IOUs, loan payments and multiple undos stay separate', async (t) => {
  const { db, say, save } = await chat(t);
  await save('I earned 1000 cash');
  await save('transfer 300 from cash to online');
  await save('I owe Rahul 150');
  await save('I repaid him 50 online');
  await save('Rahul owes me 90');
  await save('I collected 25 from Rahul in cash');
  await save('I borrowed 300 from Rahul online');
  await save('I lent Rahul 200 in cash');
  assert.deepEqual(
    (await db.load()).people.map((p) => [p.cash, p.online, p.payable, p.receivable]),
    [
      [52500, 55000, 0, 0],
      [0, 0, 40000, 26500],
    ],
  );
  for (let i = 0; i < 8; i++) await save('Undo my last transaction');
  const after = await db.load();
  assert.equal(summarize(after.people).total, 0);
  assert.equal(after.people[1].payable, 0);
  assert.equal(after.people[1].receivable, 0);
  assert.equal(after.latest, null);
  assert.equal(after.history.filter((e) => e.undone !== null).length, 8);
  assert.match((await say('undo')).message, /no transaction/);
});

test('a stale or repeated confirmation cannot execute twice, even after undo and reopening SQLite', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vl-voice-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'sample.db');
  const db = await open(t, file);
  const state = await db.load();
  const { session } = await respond('add 500 online', {}, state, db);
  const confirm = () => respond('yes', session, state, db);
  const result = await Promise.allSettled([confirm(), confirm()]);
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
  const current = await db.load();
  assert.equal(current.people[0].online, 50000);
  assert.equal(current.history.length, 1);
  const pendingUndo = await respond('undo', {}, current, db);
  const undo = () => respond('confirm', pendingUndo.session, current, db);
  await undo();
  await assert.rejects(undo, /ledger changed/);
  await assert.rejects(confirm, /ledger changed/);
  db.sql.close();
  const reopened = await open(t, file);
  assert.equal((await reopened.load()).people[0].online, 0);
  await assert.rejects(respond('confirm', session, state, reopened), /ledger changed/);
});

test('ambiguous or unsupported requests never change balances', async (t) => {
  const { db, say } = await chat(t);
  for (const text of [
    'I spent cash',
    'I spent 200',
    'I spent 500 cash and 200 online',
    'Do not add 50 online',
    'I received 1.333 cash',
    'I spent 0 cash',
    'I spent -20 cash',
    'I spent 2 or 3 rupees online',
    'I lent him 100 cash',
    'Generate QR for his share',
    'Out of that 500 belongs to Rahul',
    'I have 5 cash and online',
    'I paid Rahul online',
    'I returned 100 to Rahul online',
  ]) {
    const result = parseIntent(text, {}, await db.load());
    assert.equal(result.type, 'ask', text);
  }
  await say('split 100 between 3 people');
  assert.equal((await say("QR for Rahul's share")).request, undefined);
  assert.equal((await db.load()).history.length, 0);
});

test('follow-ups ask whether a return is a debt payment or entrusted money', async (t) => {
  const { db, say, save } = await chat(t);
  await save('I have 900 online');
  await save('300 belongs to Rahul online');
  await save('I owe Rahul 400');
  assert.match((await say('I returned 50 to Rahul online')).message, /repay your debt/);
  await save('repayment');
  const { people } = await db.load();
  assert.equal(people[0].online, 55000);
  assert.equal(people[1].online, 30000);
  assert.equal(people[1].payable, 35000);
});

test('dashboard visibility and order affect preferences only, navigation is read-only', async (t) => {
  const { db, say } = await chat(t);
  await say('Move my money to the top');
  await say('hide the people card');
  assert.equal((await say('open history')).path, '/history');
  assert.equal((await say('go to settings')).path, '/settings');
  const data = await db.load();
  assert.equal(data.layout.order[0], 'personal');
  assert.deepEqual(data.layout.hidden, ['people']);
  await say('show the people card');
  await say('hide my money');
  assert.deepEqual((await db.load()).layout.hidden, []);
  assert.equal(data.history.length, 0);
});

function speech(overrides = {}, consent = false, api = 33) {
  const events = {},
    final = [],
    partial = [],
    errors = [],
    options = [],
    phases = [];
  const native = {
    supportsOnDeviceRecognition: () => true,
    isRecognitionAvailable: () => true,
    requestPermissionsAsync: async () => ({ granted: true }),
    start: (opts) => options.push(opts),
    abort: () => {},
    stop: () => {},
    addListener(name, cb) {
      events[name] = cb;
      return {
        remove() {
          delete events[name];
        },
      };
    },
    ...overrides,
  };
  const input = createRecognizer(
    native,
    {
      allowNetwork: async () => (consent === true ? 'en-IN' : consent),
      phase: (x) => phases.push(x),
      final: (x) => final.push(x),
      partial: (x) => partial.push(x),
      error: (x) => errors.push(x),
    },
    api,
  );
  return { input, events, final, partial, errors, options, phases };
}

test('permission denial, no service and network rejection keep text fallback available', async () => {
  for (const opts of [
    { requestPermissionsAsync: async () => ({ granted: false }) },
    { isRecognitionAvailable: () => false, supportsOnDeviceRecognition: () => false },
    { supportsOnDeviceRecognition: () => false },
    {
      requestPermissionsAsync: async () => {
        throw Error('unavailable');
      },
    },
  ]) {
    const { input, options, errors, phases } = speech(opts);
    await input.listen();
    assert.equal(options.length, 0);
    assert.equal(errors.length, 1);
    assert.equal(phases.at(-1), 'idle');
  }
});

test('offline recognition accepts one final result and ignores interim, repeated and cancelled callbacks', async () => {
  const { input, options, events, final, partial } = speech();
  await input.listen();
  await input.listen();
  assert.equal(options.length, 1);
  assert.equal(options[0].requiresOnDeviceRecognition, true);
  assert.equal(options[0].recordingOptions.persist, false);
  const result = events.result;
  result({ isFinal: false, results: [{ transcript: 'I spent' }] });
  assert.deepEqual(partial, ['I spent']);
  assert.equal(final.length, 0);
  const message = { isFinal: true, results: [{ transcript: 'I spent 5 online' }] };
  result(message);
  result(message);
  await input.listen();
  const later = events.result;
  input.cancel();
  later(message);
  assert.deepEqual(final, ['I spent 5 online']);
});

test('opted-in Android recognition reports disconnect, no-match and start failures safely', async () => {
  const { input, options, events, errors, final } = speech(
    { supportsOnDeviceRecognition: () => false },
    true,
  );
  await input.listen();
  assert.equal(options[0].requiresOnDeviceRecognition, false);
  events.error({ error: 'network' });
  assert.match(errors[0], /offline/);
  await input.listen();
  events.nomatch();
  assert.equal(errors.length, 2);
  assert.equal(final.length, 0);
  const broken = speech({
    start() {
      throw Error('start failed');
    },
  });
  await broken.input.listen();
  assert.equal(broken.errors.length, 1);
});

test('older Android versions require consent even if the system advertises an offline recognizer', async () => {
  const blocked = speech({}, false, 32);
  await blocked.input.listen();
  assert.equal(blocked.options.length, 0);
  const allowed = speech({}, true, 32);
  await allowed.input.listen();
  assert.equal(allowed.options[0].requiresOnDeviceRecognition, false);
  allowed.input.cancel();
});

test('personal and combined balances are disambiguated when other people have funds', async (t) => {
  const { db, say, save } = await chat(t);
  await save('I have 800 online');
  await save('Out of that 500 belongs to Rahul');
  assert.match((await say('I currently have 900 online')).message, /including others/);
  await save('including others');
  const data = summarize((await db.load()).people);
  assert.equal(data.online, 90000);
  assert.equal(data.personal.online, 40000);
  await say('I have 700 online');
  await save('personal');
  assert.equal(summarize((await db.load()).people).online, 120000);
});

test('the remaining amount of an income excludes personal funds held before it', async (t) => {
  const { db, say, save } = await chat(t);
  await save('I have five hundred in cash');
  await save('I earned 90 cash');
  await save('Out of that 20 belongs to Maya');
  await save('Assign the remaining amount to Omar');
  assert.deepEqual(
    (await db.load()).people.map((p) => p.cash),
    [50000, 2000, 7000],
  );
  await db.execute({ kind: 'expense', account: 'cash', owner: null, amount: 1000 });
  assert.equal((await say('Out of that 50 belongs to Rita online')).session.pending, undefined);
});

test('malformed, conditional and ambiguous instructions are never submitted for confirmation', async (t) => {
  const { db, say } = await chat(t);
  for (const text of [
    'I received $200 cash',
    'I have ₹.5 online',
    'I have 500k online',
    'I spent 3e4 cash',
    'I received 2 dollars online',
    'I paid Rahul 500 online',
    'I earned 100 online if I win',
    'I spent 200 online and 100 belongs to Maya',
  ]) {
    assert.equal(parseIntent(text, {}, await db.load()).type, 'ask', text);
  }
  await say('split between 4 people');
  assert.match((await say('twelve hundred rupees')).message, /₹300/);
  await say('split between 4 people');
  assert.match((await say('one thousand two hundred rupees')).message, /₹300/);
  assert.deepEqual((await db.load()).history, []);
});

test('natural past tense, named loans and that keep people distinct from amounts', async (t) => {
  const { db, save, say } = await chat(t);
  await save('Set my cash to five hundred');
  await save("I've just received fifty in cash");
  await save('Assign that to Priya');
  await save('I owe Rahul two hundred');
  await save('I have spent fifty in cash for lunch');
  const data = await db.load();
  assert.deepEqual(
    data.people.map((p) => [p.name, p.cash, p.payable]),
    [
      ['You', 45000, 0],
      ['Priya', 5000, 0],
      ['Rahul', 0, 20000],
    ],
  );
  assert.equal(data.latest.note, 'lunch');
  assert.equal((await say('I have another 500 cash')).session.pending, undefined);
  for (const sentence of [
    'I received 100 online from him',
    'Assign 200 cash to Rahul and Priya',
    'Transfer 30 from cash to online to Rahul',
  ]) {
    assert.equal(parseIntent(sentence, {}, data).type, 'ask', sentence);
  }
});

test('dashboard preferences survive a restart and do not consume financial revisions', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vl-preferences-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'ledger.db');
  const ledger = await open(t, file);
  await ledger.dashboard({ action: 'hide', card: 'others' });
  await ledger.dashboard({ action: 'first', card: 'people' });
  ledger.sql.close();
  const state = await (await open(t, file)).load();
  assert.deepEqual(state.layout.hidden, ['others']);
  assert.equal(state.layout.order[0], 'people');
  assert.equal(state.revision, 0);
});

test('a missing speech model never triggers network recognition without per-use consent', async () => {
  const offline = speech();
  await offline.input.listen();
  offline.events.error({ error: 'language-not-supported' });
  assert.match(offline.errors[0], /speech data/);
  await offline.input.listen('android');
  assert.equal(offline.options.length, 1);
  await offline.input.listen('offline-us');
  assert.equal(offline.options[1].requiresOnDeviceRecognition, true);
  assert.equal(offline.options[1].lang, 'en-US');
  offline.input.cancel();
  const allowed = speech({}, true);
  await allowed.input.listen('android');
  assert.equal(allowed.options[0].requiresOnDeviceRecognition, false);
  assert.equal(allowed.options[0].lang, 'en-IN');
  const us = speech({}, 'en-US');
  await us.input.listen('android');
  assert.equal(us.options[0].lang, 'en-US');
  us.input.cancel();
  allowed.input.cancel();
  await allowed.input.listen();
  assert.equal(allowed.options[1].requiresOnDeviceRecognition, true);
  allowed.input.cancel();
});
