import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './sqlite.mjs';
import { respond } from '../src/voice/conversation.ts';
import { parseIntent } from '../src/voice/intent.ts';
import { amountIn } from '../src/voice/numbers.ts';
import { conversationLanguage, preferences, defaults } from '../src/voice/language.ts';
import { chooseVoice, spokenMoney, hindiReply } from '../src/voice/replies.ts';
import { createRecognizer } from '../src/voice/recognition.ts';
import { read, evaluate } from './languages.mjs';
import { hi } from '../src/i18n/hindi.ts';

test('Indian amounts and paise are identical across scripts', () => {
  for (const [roman, dev, value] of [
    ['sau', 'सौ', 10000],
    ['dedh sau', 'डेढ़ सौ', 15000],
    ['dhai sau', 'ढाई सौ', 25000],
    ['paanch sau', 'पाँच सौ', 50000],
    ['ek hazaar', 'एक हज़ार', 100000],
    ['dedh hazaar', 'डेढ़ हजार', 150000],
    ['dhai hazaar', 'ढाई हजार', 250000],
    ['das hazaar', 'दस हजार', 1000000],
    ['ek lakh', 'एक लाख', 10000000],
    ['ek lakh bees hazaar teen sau pachaas', 'एक लाख बीस हज़ार तीन सौ पचास', 12035000],
    ['₹1,20,025.09', '₹१,२०,०२५.०९', 12002509],
    ['do sau rupees pachas paise', 'दो सौ रुपये पचास पैसे', 20050],
  ]) {
    assert.equal(amountIn(roman), value, roman);
    assert.equal(amountIn(dev), value, dev);
  }
  for (const bad of ['dedh', 'dhai sau sau', '५०० ७००', '१२.९९९', 'do sau ya teen sau'])
    assert.throws(() => amountIn(bad), bad);
});

async function chat(t, today) {
  const db = await open(t);
  let state = {};
  const say = async (input) => {
    const prev = state;
    const reply = await respond(input, prev, await db.load(), db, today);
    state = reply.session;
    return { ...reply, translation: hindiReply(reply, prev) };
  };
  return { say, db };
}

test('Hindi preview, Roman correction and two concurrent confirmations save once', async (t) => {
  const { say, db } = await chat(t);
  await say('Bank mein 8991 rupaye hain.');
  await say('yes');
  const a = await say('Online se 200 petrol ke liye kaat do.');
  assert.match(a.translation, /पेट्रोल.*ऑनलाइन.*₹200/);
  const b = await say('Nahi, 250 kar do.');
  assert.match(b.translation, /₹250/);
  const before = await db.load();
  assert.equal(before.people[0].online, 899100);
  const results = await Promise.allSettled(
    ['Haan', 'हाँ'].map((s) => respond(s, b.session, before, db)),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const d = await db.load();
  assert.equal(d.people[0].online, 874100);
  assert.equal(d.expenses.length, 1);
  assert.equal(d.latest.category, 'Transport');
});

test('cross-language ownership, cancel, corrections, account follow-up, queries and undo', async (t) => {
  const { say, db } = await chat(t);
  await say('मेरे पास पाँच हजार रुपये नकद हैं।');
  await say('confirm');
  await say('Bank mein 8991 rupaye hain.');
  await say('हाँ');
  await say('Usmein se 7000 Rahul ke hain.');
  await say('yes');
  const start = await db.load();
  assert.equal(start.people[0].online, 199100);
  assert.equal(start.people[1].name, 'Rahul');
  assert.equal(start.people[1].online, 700000);
  await say('पेट्रोल के लिए दो सौ रुपये ऑनलाइन खर्च किए।');
  await say('नहीं, ढाई सौ कर दो।');
  const p = await say('use cash');
  assert.equal(p.session.pending.command.amount, 25000);
  assert.equal(p.session.pending.command.account, 'cash');
  await say('नहीं');
  await say('हाँ');
  assert.deepEqual(await db.load(), start);
  assert.equal((await say('I spent 300 on lunch')).session.followUp.field, 'account');
  await say('नकद');
  await say('haan');
  assert.equal((await db.load()).people[0].cash, 470000);
  assert.match((await say('आज कितना खर्चा हुआ?')).translation, /₹300/);
  await say('Pichla transaction undo karo.');
  await say('हाँ');
  assert.equal((await db.load()).people[0].cash, 500000);
  await say('Maine petrol pe cash kharch kiye');
  await say('dedh sau');
  await say('yes');
  assert.equal((await db.load()).latest.amount, 15000);
  await say('Rahul ne 500 rupaye wapas diye.');
  const pay = await say('online');
  assert.equal(pay.session.pending.command.kind, 'collect');
  assert.equal(pay.session.pending.command.person, 'Rahul');
  await assert.rejects(say('haan'), /exceeds/);
});
test('uncertainty, negatives, alternatives and missing date never create a pending mutation', async (t) => {
  const db = await open(t);
  const d = await db.load();
  for (const text of [
    'Kal petrol ke liye 200 cash kaat do',
    'नकद से लगभग पचास काट दो',
    '200 ya 300 cash kharch kiye',
    'सौ नकद मत जोड़ो',
    'नकद १० और ऑनलाइन ८० खर्च किए',
    'नकद डेढ़ खर्च किए',
    'cash se 50 nahi kaatna',
    'पेट्रोल के लिए शायद २०० दिए',
    'मेरे पास १०.९८७ नकद हैं',
  ]) {
    assert.equal(parseIntent(text, {}, d).type, 'ask', text);
  }
  assert.deepEqual(await db.load(), d);
});
test('manual locales, optional API 34 switches, offline fallback and consent are independent', async () => {
  for (const [android, recognition, offline, consent] of [
    [33, 'hi-IN', true, false],
    [33, 'en-IN', true, false],
    [34, 'en-US', true, false],
    [34, 'auto', true, false],
    [33, 'auto', true, false],
    [32, 'hi-IN', false, false],
    [32, 'hi-IN', false, 'hi-IN'],
    [35, 'auto', false, 'en-IN'],
  ]) {
    const events = {},
      starts = [],
      final = [];
    let prompts = 0;
    const native = {
      addListener: (key, cb) => {
        events[key] = cb;
        return { remove() {} };
      },
      abort() {},
      supportsOnDeviceRecognition: () => offline,
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      start: (o) => starts.push(o),
    };
    const session = createRecognizer(
      native,
      {
        phase() {},
        error() {},
        partial() {},
        allowNetwork: async () => {
          prompts++;
          return consent;
        },
        final: (...args) => final.push(args),
      },
      android,
      recognition,
    );
    await session.listen();
    assert.equal(prompts, offline ? 0 : 1);
    if (!consent && !offline) {
      assert.equal(starts.length, 0);
      continue;
    }
    const options = starts[0];
    assert.equal(options.lang, recognition === 'auto' ? 'en-IN' : recognition);
    assert.equal(options.requiresOnDeviceRecognition, offline);
    const auto = android >= 34 && recognition === 'auto';
    assert.equal(!!options.androidIntentOptions, auto);
    if (auto) {
      assert.equal(options.androidIntentOptions.EXTRA_ENABLE_LANGUAGE_SWITCH, 'balanced');
      assert.deepEqual(options.androidIntentOptions.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, [
        'en-IN',
        'en-US',
        'hi-IN',
      ]);
      events.languagedetection({ confidence: 0.8, detectedLanguage: 'hi-IN' });
      events.languagedetection({ confidence: 0.5, detectedLanguage: 'en-US' });
    }
    const result = { isFinal: true, results: [{ transcript: 'हाँ' }] };
    events.result(result);
    events.result(result);
    assert.deepEqual(final, [['हाँ', auto ? 'hi-IN' : undefined]]);
  }
});

test('language settings, translation keys, preferred voices and spoken paise', () => {
  assert.deepEqual(preferences('bad json'), defaults);
  const pref = { ui: 'en', recognition: 'hi-IN', response: 'follow' };
  assert.deepEqual(preferences(JSON.stringify(pref)), pref);
  assert.equal(conversationLanguage('नकद'), 'hi');
  assert.equal(conversationLanguage('Nahi, 250 kar do.'), 'hi');
  assert.equal(conversationLanguage('cash', 'hi'), 'hi');
  assert.equal(conversationLanguage('change amount to 300', 'hi'), 'en');
  assert.equal(hi('Cash'), 'नकद');
  assert.equal(hi('Online'), 'ऑनलाइन');
  assert.equal(hi('You owe'), 'आपको देने हैं');
  const voices = ['en-US', 'hi_IN', 'en-IN'].map((language) => ({ language, identifier: language }));
  assert.equal(chooseVoice(voices, 'hi').identifier, 'hi_IN');
  assert.equal(chooseVoice(voices, 'en').identifier, 'en-IN');
  assert.equal(chooseVoice(voices, 'en', true).identifier, 'en-US');
  assert.equal(chooseVoice(voices.slice(0, 1), 'hi'), undefined);
  assert.equal(spokenMoney('₹1,234.05', 'hi'), '1234 रुपये और 5 पैसे');
});
test('multilingual command coverage and rejection safety', () => {
  const golden = read('languages'),
    held = read('languages-held-out');
  for (const lang of ['en', 'hi', 'mix']) {
    const texts = new Set(golden.map((x) => x[lang]));
    assert.ok(texts.size >= 100);
    assert.equal(
      held.some((row) => texts.has(row[lang])),
      false,
    );
    for (const r of golden) {
      const text = r[lang];
      // The accuracy report keeps the original yesterday label. In the app,
      // require a date question for an imperative with no tense cue.
      const ambiguousDate = /^(?:kal |कल ).*(?:kaat do|काट दो)$/i.test(text);
      const expected = ambiguousDate ? { intent: 'ask', clarify: 'date' } : r.expected;
      assert.deepEqual(evaluate(text, expected), [], text);
    }
  }
});

test('a Hindi date clarification keeps the original amount, description and account', async (t) => {
  const { say, db } = await chat(t, '2026-12-26');
  const before = await db.load();
  const question = await say('कल ऑनलाइन से पेट्रोल के लिए ३२० रुपये काट दो');
  assert.equal(question.session.followUp.field, 'date');
  const reply = await say('yesterday');
  const c = reply.session.pending.command;
  assert.equal(c.day, '2026-12-25');
  assert.equal(c.amount, 32000);
  assert.equal(c.account, 'online');
  assert.equal(c.description, 'Petrol');
  assert.deepEqual(await db.load(), before);
});
