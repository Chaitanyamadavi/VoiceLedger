import type { Command, Person } from '../types/ledger.ts';
import type { Conversation, Reply } from './conversation.ts';
import { hi } from '../i18n/hindi.ts';
import { rupees } from '../utils/money.ts';
import { allocation } from '../repositories/expenses.ts';
import { localDay } from '../utils/dates.ts';
import type { Language } from './language.ts';

export function chooseVoice<T extends { language: string; identifier: string }>(
  voices: T[],
  lang: Language,
  us = false,
) {
  const requested = lang === 'hi' ? 'hi-in' : us ? 'en-us' : 'en-in';
  const key = (v: T) => v.language.toLowerCase().replace('_', '-');
  const available = voices.filter((v) => key(v).split('-')[0] === lang);
  const local = available.filter((v) => !/(network|online)/i.test(v.identifier));
  return (
    local.find((v) => key(v) === requested) ??
    local[0] ??
    available.find((v) => key(v) === requested) ??
    available[0]
  );
}

export function spokenMoney(s: string, language: Language) {
  return s.replace(/₹([\d,]+)(?:\.(\d\d))?/g, (_, amount: string, paise?: string) => {
    const number = amount.replaceAll(',', '');
    return language === 'hi'
      ? number + ' रुपये' + (paise ? ' और ' + Number(paise) + ' पैसे' : '')
      : number + ' rupees' + (paise ? ' and ' + Number(paise) + ' paise' : '');
  });
}

export function walletHindi(p: Person) {
  return (
    (p.id === 1 ? 'आपके पैसे' : p.name) +
    ' · नकद ' +
    rupees(p.cash) +
    ', ऑनलाइन ' +
    rupees(p.online) +
    ', कुल ' +
    rupees(p.cash + p.online) +
    '।'
  );
}

export function previewHindi(c: Command) {
  const amount = rupees(c.amount);
  const account = 'account' in c ? hi(c.account) : '';
  const owner = 'owner' in c && c.owner ? c.owner + ' के' : 'आपके';
  const date = c.day === localDay() ? 'आज' : c.day;
  const description = hi(c.description ?? 'Expense');
  const person = 'person' in c ? c.person : '';
  let summary = '';
  if (c.settlement)
    summary =
      'क्या आपने ' +
      (c.description ?? '').replace('Split payment from ', '') +
      ' से ' +
      account +
      ' में ' +
      amount +
      ' मिलने की जाँच कर ली है';
  else if (c.participants) {
    const { share } = allocation(c.amount, c.participants);
    summary =
      description +
      ' का पूरा बिल ' +
      amount +
      ' ' +
      account +
      ' से दर्ज करूँ? आपका हिस्सा ' +
      rupees(share) +
      ', बाकी लोगों से ' +
      rupees(c.amount - share) +
      ' मिलने हैं। दर्ज करूँ';
  } else
    switch (c.kind) {
      case 'expense':
        summary = c.editId
          ? description +
            ' का खर्च बदलकर ' +
            amount +
            ' · ' +
            account +
            ' · ' +
            hi(c.category ?? 'Other') +
            ' करूँ'
          : description + ' के लिए ' + owner + ' ' + account + ' खाते से ' + amount + ' घटाऊँ';
        break;
      case 'income':
        summary = owner + ' ' + account + ' खाते में ' + amount + ' जोड़ूँ';
        break;
      case 'set':
        summary = owner + ' ' + account + ' खाते की शेष राशि ' + amount + ' सेट करूँ';
        break;
      case 'assign':
        summary =
          owner + ' ' + account + ' खाते में से ' + amount + ' ' + (c.to ?? 'आप') + ' के नाम करूँ';
        break;
      case 'transfer':
        summary =
          owner +
          ' ' +
          account +
          ' खाते से ' +
          (c.account === 'cash' ? 'ऑनलाइन' : 'नकद') +
          ' में ' +
          amount +
          ' भेजूँ';
        break;
      case 'lend':
        summary = person + ' को ' + amount + ' ' + account + ' उधार देना दर्ज करूँ';
        break;
      case 'borrow':
        summary = person + ' से ' + amount + ' ' + account + ' उधार लेना दर्ज करूँ';
        break;
      case 'collect':
        summary = person + ' से ' + amount + ' ' + account + ' में वापस मिलना दर्ज करूँ';
        break;
      case 'repay':
        summary = person + ' को ' + amount + ' ' + account + ' से उधार चुकाना दर्ज करूँ';
        break;
      case 'payable':
        summary = person + ' को ' + amount + ' देने हैं। यह उधार दर्ज करूँ';
        break;
      case 'receivable':
        summary = person + ' से ' + amount + ' लेने हैं। यह उधार दर्ज करूँ';
        break;
    }
  return date + ' · ' + summary + '? हाँ कहें या रद्द करें।';
}

export function hindiReply(reply: Reply, previous: Conversation) {
  if (reply.hindi) return reply.hindi;
  const { pending, followUp } = reply.session;
  if (pending?.kind === 'save') {
    if (previous.pending === pending)
      return 'सुधार समझ नहीं आया। एक बार में एक विवरण बदलें या रद्द करें।';
    return previewHindi(pending.command);
  }
  if (followUp)
    return {
      account: 'कौन सा खाता, नकद या ऑनलाइन?',
      amount: 'कितने रुपये?',
      date: 'किस दिन? तारीख या दिन बताइए।',
      description: 'खर्च किस चीज़ पर हुआ?',
      direction: 'नकद से ऑनलाइन या ऑनलाइन से नकद?',
      name: 'किसका नाम दर्ज करूँ?',
      scope: 'सिर्फ़ आपके पैसे या दूसरों के पैसे भी शामिल हैं?',
      ownership: 'यह आपकी आय है, किसी और के लिए रखे पैसे हैं या उधार वापस मिला है?',
      return: 'रखे हुए पैसे वापस किए या उधार चुकाया?',
      count: 'आपको मिलाकर कुल कितने लोग हैं?',
    }[followUp.field];
  const known = hi(reply.message);
  if (known !== reply.message) return known;
  if (reply.path) return hi(reply.path.slice(1) || 'Home') + ' खोल रहे हैं।';
  if (reply.message.includes('updated on Home')) return 'होम का क्रम या दृश्यता बदल गई है।';
  if (reply.message.includes('Several bills')) return 'एक से अधिक बिल मिले। साझा बिल में सही बिल चुनें।';
  if (reply.message.includes('No outstanding share'))
    return 'कोई हिस्सा बकाया नहीं है। साझा बिल जाँचें।';
  return 'कृपया एक स्पष्ट निर्देश दें। राशि, खाता या नाम जाँचें।';
}
