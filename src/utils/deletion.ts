import type { Expense } from '../types/ledger.ts';
import { rupees } from './money.ts';
import { hi } from '../i18n/hindi.ts';

export function expenseLabel(e: Expense, hindi = false) {
  const t = hindi ? hi : (s: string) => s;
  const owner = e.ownerId === 1 ? t('Personal') : e.name;
  const time = new Date(e.created).toLocaleTimeString(hindi ? 'hi-IN' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
  return [t(e.description), rupees(e.amount), t(e.bucket), owner, e.day, time, '#' + e.id].join(' · ');
}

// Manual, typed and spoken confirmation must describe exactly the same effects.
export function deletionPrompt(e: Expense, restore: boolean, hindi = false) {
  let text = expenseLabel(e, hindi) + '\n';
  const account = hindi ? hi(e.bucket) : e.bucket;
  const amount = rupees(e.amount);
  text += hindi
    ? restore
      ? account + ' से ' + amount + ' फिर घटाएँ?'
      : account + ' में ' + amount + ' वापस जोड़ें?'
    : restore
      ? 'Deduct ' + amount + ' from ' + account + ' again?'
      : 'Return ' + amount + ' to ' + account + '?';
  if (e.share) {
    text +=
      '\n' +
      (hindi
        ? restore
          ? 'साझा बिल और बकाया फिर दिखेंगे।'
          : 'पूरा साझा बिल और बकाया हटेंगे।'
        : restore
          ? 'Restore the full split bill and its dues.'
          : 'Remove the full split bill and its dues.');
  }
  if (e.receipts) {
    text +=
      '\n' +
      (hindi
        ? restore
          ? 'मिले भुगतान फिर जोड़ें'
          : 'मिले भुगतान भी घटाएँ'
        : restore
          ? 'Also add back linked receipts'
          : 'Also subtract linked receipts');
    text +=
      ' · ' +
      (hindi ? 'नकद ' : 'cash ') +
      rupees(e.receipts.cash) +
      (hindi ? ' · ऑनलाइन ' : ' · online ') +
      rupees(e.receipts.online);
  }
  return text;
}
