import { useLanguage } from '../i18n/preferences';
import { categoryFor, categories } from '../ledger/spending';
import { localDay } from '../utils/dates';
import { decimalInput, LedgerError, parsePaise } from '../utils/money';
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

const debtKinds: DebtKind[] = ['lend', 'borrow', 'collect', 'repay', 'receivable', 'payable'];

export default function EntryForm() {
  const { t } = useLanguage();

  const params = useLocalSearchParams<{ kind?: string; editId?: string; day?: string }>();
  const { execute, people, money, expenses, otherExpenses, mappings, revision, hidden } = useLedger();
  const [expected] = useState(revision);
  const [edit] = useState(() =>
    [...expenses, ...otherExpenses].find((e) => e.id === Number(params.editId)),
  );
  const [day, date] = useState(edit?.day ?? params.day ?? localDay());
  const [description, describe] = useState(edit?.description ?? '');
  const [category, categorize] = useState(edit?.category ?? '');
  const [remember, rememberChoice] = useState(false);
  const automatic = categoryFor(description || 'Expense', mappings);
  const initial =
    typeof params.kind === 'string' && Object.prototype.hasOwnProperty.call(titles, params.kind)
      ? (params.kind as Kind)
      : 'income';
  const [kind, setKind] = useState(initial);
  const [owner, setOwner] = useState<Owner>(edit && edit.ownerId !== 1 ? edit.name : null);
  const [other, setOther] = useState<Owner>('');
  const [account, setAccount] = useState<Account>(edit?.bucket ?? 'cash');
  const [input, setInput] = useState(edit ? decimalInput(edit.amount) : '');
  const [note, setNote] = useState(edit?.note ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const allowLeaving = usePreventRemove(saving);
  const lock = useRef(false);
  if (params.editId && (!edit || hidden || kind !== 'expense'))
    return (
      <Form>
        <Text style={ui.body}>{t('Show amounts and select an active expense.')}</Text>
      </Form>
    );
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
      const base = {
        amount,
        note,
        day,
        ...(kind === 'expense'
          ? {
              description: description.trim() || note.trim() || 'Expense',
              category: category.trim() || undefined,
              remember,
              editId: edit?.id,
            }
          : {}),
      };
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
      await execute(command, expected);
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
      <Stack.Screen
        options={{
          title: edit ? t('Edit expense') : debt ? t('Debts') : t(titles[kind]),
          gestureEnabled: !saving,
        }}
      />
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
      <Text style={ui.body}>
        {edit ? t('Owner') + ' · ' + (owner ?? t('Personal')) : t(guidance[kind])}
      </Text>
      <Field
        label={kind === 'set' ? 'New balance (₹)' : 'Amount (₹)'}
        numeric
        value={input}
        set={setInput}
        hint="0.00"
      />
      {!debt && !edit && (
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
          {t('Outstanding ·')}{' '}
          {money((kind === 'collect' ? counterparty?.receivable : counterparty?.payable) ?? 0)}
        </Text>
      )}
      {!noMovement && (
        <View style={ui.section}>
          <Text style={ui.label}>
            {kind === 'transfer' ? t('From account') : debt ? t('Your account') : t('Account')}
          </Text>
          <Choices items={accounts} selected={account} onChange={setAccount} />
          <Text style={ui.body}>
            {t('Current balance · ')}
            {money(selected?.[account] ?? 0)}
            {kind === 'transfer' && (account === 'cash' ? '   →   Online' : '   →   Cash')}
          </Text>
        </View>
      )}
      <Field label="Date · YYYY-MM-DD" value={day} set={date} maxLength={10} />
      {kind === 'expense' && (
        <>
          {!!edit?.share && (
            <Text style={ui.body}>
              {t('This is a shared bill. Only its details and date can change. Your share is')}{' '}
              {money(edit.share)}.
            </Text>
          )}
          <Field
            label="Description"
            value={description}
            set={(v) => {
              describe(v);
              categorize('');
              rememberChoice(false);
            }}
            maxLength={200}
            hint="What did you buy?"
          />
          <Field
            label="Category · type your own or choose"
            value={category}
            set={categorize}
            hint={automatic}
          />
          <Choices
            items={categories.map((value) => ({ value, title: value }))}
            selected={category || automatic}
            onChange={categorize}
          />
          {!!description.trim() && (
            <ActionButton
              title={
                remember
                  ? '✓ Remember category for this description'
                  : 'Remember category for this description'
              }
              onPress={() => rememberChoice(!remember)}
            />
          )}
        </>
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
            : edit
              ? 'Save changes'
              : debt
                ? 'Save debt entry'
                : kind === 'expense'
                  ? 'Record expense'
                  : t(titles[kind])
        }
        icon="check"
        disabled={saving}
        onPress={save}
      />
    </Form>
  );
}
