import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useRef, useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { ActionButton, Choices } from '../components/controls';
import { ErrorText, Field, Form, OwnerField } from '../components/form';
import { useLedger } from '../components/ledger-provider';
import { ui } from '../components/theme';
import { findOwner } from '../ledger/rules';
import type { Account, Command, DebtKind, Kind, Owner } from '../types/ledger';
import { accounts, guidance, titles } from '../utils/entries';
import { LedgerError, parsePaise } from '../utils/money';

const debtKinds: DebtKind[] = ['lend', 'borrow', 'collect', 'repay', 'receivable', 'payable'];

export default function EntryForm() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const initial =
    typeof params.kind === 'string' && Object.prototype.hasOwnProperty.call(titles, params.kind)
      ? (params.kind as Kind)
      : 'income';
  const [kind, setKind] = useState(initial);
  const [owner, setOwner] = useState<Owner>(null);
  const [other, setOther] = useState<Owner>('');
  const [account, setAccount] = useState<Account>('cash');
  const [input, setInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const allowLeaving = usePreventRemove(saving);
  const lock = useRef(false);
  const { execute, people, money } = useLedger();
  const debt = debtKinds.some((item) => item === kind);
  const noMovement = kind === 'receivable' || kind === 'payable';
  const selected = findOwner(people, owner);
  const counterparty = findOwner(people, other);

  async function save() {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    Keyboard.dismiss();
    try {
      const amount = parsePaise(input);
      const base = { amount, note };
      let command: Command;
      switch (kind) {
        case 'assign':
          command = { ...base, kind, owner, account, to: other };
          break;
        case 'receivable':
        case 'payable':
          command = { ...base, kind, person: other ?? '' };
          break;
        case 'lend':
        case 'borrow':
        case 'collect':
        case 'repay':
          command = { ...base, kind, person: other ?? '', account };
          break;
        default:
          command = { ...base, kind, owner, account };
      }
      await execute(command);
    } catch (reason) {
      setError(
        reason instanceof LedgerError ? reason.message : 'Could not save this entry. Please try again.',
      );
      lock.current = false;
      setSaving(false);
      return;
    }
    setSaving(false);
    allowLeaving();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Form>
      <Stack.Screen options={{ title: debt ? 'Debts' : titles[kind], gestureEnabled: !saving }} />
      {debt && (
        <Choices
          items={debtKinds.map((value) => ({ value, title: titles[value] }))}
          selected={kind}
          onChange={(value) => {
            setError('');
            setKind(value);
          }}
        />
      )}
      <Text style={ui.body}>{guidance[kind]}</Text>
      <Field
        label={kind === 'set' ? 'New balance (₹)' : 'Amount (₹)'}
        numeric
        value={input}
        set={setInput}
        hint="0.00"
      />
      {!debt && (
        <OwnerField
          label={kind === 'assign' ? 'Current owner' : 'Owner'}
          value={owner}
          onChange={setOwner}
        />
      )}
      {(debt || kind === 'assign') && (
        <OwnerField
          label={debt ? 'Person' : 'New owner'}
          value={other}
          onChange={setOther}
          allowSelf={!debt}
        />
      )}
      {(kind === 'collect' || kind === 'repay') && (
        <Text style={ui.body}>
          Outstanding ·{' '}
          {money((kind === 'collect' ? counterparty?.receivable : counterparty?.payable) ?? 0)}
        </Text>
      )}
      {!noMovement && (
        <View style={ui.section}>
          <Text style={ui.label}>
            {kind === 'transfer' ? 'From account' : debt ? 'Your account' : 'Account'}
          </Text>
          <Choices items={accounts} selected={account} onChange={setAccount} />
          <Text style={ui.body}>
            Current balance · {money(selected?.[account] ?? 0)}
            {kind === 'transfer' && (account === 'cash' ? '   →   Online' : '   →   Cash')}
          </Text>
        </View>
      )}
      <Field
        label="Note (optional)"
        value={note}
        set={setNote}
        maxLength={200}
        hint="What was this for?"
      />
      <ErrorText message={error} />
      <ActionButton
        primary
        title={
          saving
            ? 'Saving…'
            : debt
              ? 'Save debt entry'
              : kind === 'expense'
                ? 'Record expense'
                : titles[kind]
        }
        icon="check"
        disabled={saving}
        onPress={save}
      />
    </Form>
  );
}
