import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { ActionButton, Heading, Choices } from '../../components/controls';
import { Form, Field } from '../../components/form';
import { useLedger } from '../../components/ledger-provider';
import { ui } from '../../components/theme';
import { decimalInput, parsePaise, rupees, LedgerError } from '../../utils/money';
import { accounts } from '../../utils/entries';
import { dayLabel } from '../../utils/dates';
import type { Account, Participant } from '../../types/ledger';

function Member({ member: m }: { member: Participant }) {
  const { execute, money, revision, hidden } = useLedger();
  const [show, set] = useState(false);
  const [account, select] = useState<Account>('online');
  const [amount, input] = useState(decimalInput(m.due));
  function confirm() {
    try {
      const value = parsePaise(amount);
      if (value <= 0 || value > m.due)
        throw new LedgerError('Enter a positive amount up to the remaining share.');
      Alert.alert(
        'Confirm payment received?',
        'Verify ' + rupees(value) + ' from ' + m.name + ' in your ' + account + ' account first.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Received',
            onPress: () =>
              execute(
                { kind: 'income', owner: null, account, amount: value, settlement: m.id },
                revision,
              ).catch(() =>
                Alert.alert('Could not record payment', 'Check the outstanding amount and try again.'),
              ),
          },
        ],
      );
    } catch (e) {
      Alert.alert(e instanceof LedgerError ? e.message : 'Check the amount.');
    }
  }
  return (
    <View style={ui.section}>
      <View style={ui.divider} />
      <View style={ui.between}>
        <Text style={[ui.label, { flex: 1 }]}>{m.name}</Text>
        <Text style={ui.label}>{m.due ? money(m.due) + ' due' : 'Paid'}</Text>
      </View>
      <Text style={ui.caption}>
        Share {money(m.amount)} · Received {money(m.amount - m.due)}
      </Text>
      {!!m.due && !hidden && (
        <>
          <View style={ui.row}>
            <View style={{ flex: 1 }}>
              <ActionButton
                icon="qrcode"
                title="Generate QR"
                onPress={() => router.push({ pathname: '/upi', params: { participant: String(m.id) } })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ActionButton title={show ? 'Cancel' : 'Mark received'} onPress={() => set(!show)} />
            </View>
          </View>
          {show && (
            <>
              <Field label="Amount received (₹)" value={amount} set={input} numeric />
              <Choices items={accounts} selected={account} onChange={select} />
              <ActionButton primary title="Confirm receipt" onPress={confirm} />
            </>
          )}
        </>
      )}
    </View>
  );
}

export default function Splits() {
  const { bills, money, hidden } = useLedger();
  return (
    <Form>
      <Text style={ui.title}>Splits</Text>
      <ActionButton primary title="Split a bill" icon="plus" onPress={() => router.push('/split')} />
      <Text style={ui.body}>
        {hidden
          ? 'Show amounts on Home to request or record payments.'
          : 'Share a QR or link for each remaining amount. Mark received only after checking the payment.'}
      </Text>
      {!bills.length && (
        <View style={ui.card}>
          <Heading>No shared bills yet</Heading>
          <Text style={ui.body}>Record a bill you paid to track what each person owes you.</Text>
        </View>
      )}
      {bills.map((b) => (
        <View key={b.id} style={ui.card}>
          <Heading>{b.description}</Heading>
          <Text style={ui.caption}>
            {dayLabel(b.day)} · {b.account} · {money(b.amount)}
          </Text>
          <Text style={ui.body}>
            Your share {money(b.share)} · Outstanding{' '}
            {money(b.participants.reduce((sum, p) => sum + p.due, 0))}
          </Text>
          {b.participants.map((m) => (
            <Member key={m.id + '-' + m.due} member={m} />
          ))}
        </View>
      ))}
    </Form>
  );
}
