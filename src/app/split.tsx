import { useLanguage } from '../i18n/preferences';
import { router } from 'expo-router';
import { Alert, Keyboard, Text, View } from 'react-native';
import type { Account } from '../types/ledger';
import { Choices, ActionButton, Heading } from '../components/controls';
import { accounts } from '../utils/entries';
import { parsePaise, LedgerError, rupees } from '../utils/money';
import { allocation } from '../repositories/expenses';
import { localDay } from '../utils/dates';
import { useState } from 'react';
import { ErrorText, Field, Form } from '../components/form';
import { ui } from '../components/theme';
import { splitBill } from '../utils/tools';
import { useLedger } from '../components/ledger-provider';

export default function Split() {
  const { t } = useLanguage();

  const { assistant, execute, revision } = useLedger();
  const [amount, setAmount] = useState('');
  const [count, setCount] = useState('2');
  const [result, setResult] = useState<ReturnType<typeof splitBill>>();
  const [error, setError] = useState('');

  const [names, set] = useState<string[]>([]);
  const [description, describe] = useState('');
  const [day, date] = useState(localDay);
  const [account, select] = useState<Account>('online');
  const [busy, lock] = useState(false);
  function record() {
    try {
      const total = parsePaise(amount);
      const { participants, share } = allocation(total, names);
      Alert.alert(
        t('Record full bill?'),
        t('Debit ') +
          rupees(total) +
          t(' from personal ') +
          t(account) +
          t('. Your share is ') +
          rupees(share) +
          t('. Others owe ') +
          rupees(total - share) +
          '.',
        [
          { text: t('Cancel'), style: 'cancel' },
          {
            text: t('Record'),
            onPress: async () => {
              lock(true);
              try {
                await execute(
                  {
                    kind: 'expense',
                    owner: null,
                    day,
                    amount: total,
                    account,
                    participants: participants.map((p) => p.name),
                    description: description.trim() || 'Shared bill',
                  },
                  revision,
                );
                assistant.update({ session: {} });
                router.replace('/splits');
              } catch (e) {
                lock(false);
                Alert.alert(e instanceof LedgerError ? t(e.message) : t('Could not save bill.'));
              }
            },
          },
        ],
      );
    } catch (e) {
      Alert.alert(e instanceof LedgerError ? t(e.message) : t('Check the shares.'));
    }
  }
  function calculate() {
    Keyboard.dismiss();
    try {
      const split = splitBill(amount, count);
      if (split.count > 100) throw new LedgerError('Up to 100 people per bill.');
      set(Array.from({ length: split.count - 1 }, (_, i) => names[i] ?? ''));
      setResult(split);
      assistant.update({ session: { person: assistant.get().session.person, split } });
      setError('');
    } catch (e) {
      setError(e instanceof LedgerError ? t(e.message) : 'Check the amount and number of people.');
    }
  }

  return (
    <Form>
      <Text style={ui.body}>
        {t(
          'Divide a bill equally, including yourself. Calculate first. Record only if you paid the full bill and haven’t already entered it.',
        )}
      </Text>
      <Field
        label="Bill total (₹)"
        numeric
        value={amount}
        hint="0.00"
        set={(v) => {
          setResult(undefined);
          setAmount(v);
        }}
      />
      <Field
        label="Number of people"
        numeric
        value={count}
        set={(v) => {
          setResult(undefined);
          setCount(v);
        }}
      />
      <ErrorText message={error} />
      <ActionButton title="Calculate shares" primary onPress={calculate} />
      {result && (
        <View style={ui.card} accessibilityLiveRegion="polite">
          <Heading>{t('Individual shares')}</Heading>
          <Text selectable style={ui.heading}>
            {result.count - result.extra} × {rupees(result.standard)}
          </Text>
          {result.extra > 0 && (
            <>
              <Text selectable style={ui.heading}>
                {result.extra} × {rupees(result.standard + 1)}
              </Text>
              <Text style={ui.body}>
                {t('The second group pays one extra paisa each to match the bill exactly.')}
              </Text>
            </>
          )}
        </View>
      )}
      {result && (
        <>
          <Heading>{t('Record a bill you paid')}</Heading>
          <Text style={ui.body}>
            {t('Your share · ')}
            {rupees(result.standard + (result.extra ? 1 : 0))}
          </Text>
          <Field
            label="Bill description"
            hint="Dinner"
            value={description}
            set={describe}
            maxLength={200}
          />
          <Field label="Date · YYYY-MM-DD" value={day} set={date} />
          <Text style={ui.label}>{t('Paid from')}</Text>
          <Choices items={accounts} selected={account} onChange={select} />
          {names.map((value, i) => (
            <Field
              key={i}
              label={
                'Participant ' +
                (i + 1) +
                ' · ' +
                rupees(result.standard + (i + 1 < result.extra ? 1 : 0))
              }
              hint={'Guest ' + (i + 1)}
              value={value}
              set={(v) => set(names.map((n, j) => (i === j ? v : n)))}
            />
          ))}
          <ActionButton primary disabled={busy} title="Record and track payments" onPress={record} />
        </>
      )}
    </Form>
  );
}
