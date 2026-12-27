import { useLanguage } from '../i18n/preferences';
import { useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import type { Conversation } from '../voice/conversation';
import { decimalInput } from '../utils/money';
import { ActionButton } from './controls';
import { Field } from './form';
import { ui } from './theme';

export function Preview({
  pending,
  change,
  disabled,
}: {
  pending: Conversation['pending'];
  change: (s: string) => Promise<void>;
  disabled: boolean;
}) {
  const { t } = useLanguage();

  const [key, set] = useState('');
  const [input, edit] = useState('');
  if (pending?.kind !== 'save') return null;
  const c = pending.command;
  const locked = !!(c.editId || c.participants || c.settlement);
  const rows: [string, string, boolean?][] = [
    [
      'Type',
      c.settlement
        ? 'Split receipt'
        : c.participants
          ? 'Split bill'
          : c.editId
            ? 'Edit expense'
            : c.kind,
      locked || !('owner' in c) || c.kind === 'assign',
    ],
    ['Amount', decimalInput(c.amount)],
    ['Date', c.day ?? 'Today'],
    ['Account', 'account' in c ? c.account : 'No movement', !('account' in c)],
    ['Owner', 'owner' in c ? (c.owner ?? 'Personal') : 'Personal', locked || !('owner' in c)],
  ];
  if (c.kind === 'expense')
    rows.push(['Description', c.description ?? 'Expense'], ['Category', c.category ?? 'Other']);
  if (c.participants) rows.push(['Names', c.participants.join(', ')]);
  if ('person' in c || c.kind === 'assign' || c.settlement)
    rows.push(['Person', pending.person ?? 'Somebody else', !!c.settlement]);
  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.caption}>
        {t('Tap a field to correct it or say “make it 250”. Category changes are remembered.')}
      </Text>
      {rows.map(([field, value, fixed]) => (
        <Pressable
          key={field}
          style={[ui.between, { minHeight: 42 }]}
          disabled={fixed || disabled}
          accessibilityRole={fixed ? 'text' : 'button'}
          onPress={() => {
            set(field);
            edit(value);
          }}
        >
          <Text style={ui.caption}>{t(field)}</Text>
          <Text style={[fixed ? ui.label : ui.link, { flex: 1, textAlign: 'right' }]}>
            {['Names', 'Person', 'Owner'].includes(field) && value !== 'Personal' ? value : t(value)}
          </Text>
        </Pressable>
      ))}
      {key && (
        <>
          <Field
            label={'Correct ' + key.toLowerCase()}
            numeric={key === 'Amount'}
            value={input}
            set={edit}
            maxLength={250}
          />
          <ActionButton
            disabled={!input.trim() || disabled}
            title="Apply correction"
            onPress={() => {
              set('');
              void change(key + ' to ' + input);
            }}
          />
        </>
      )}
    </View>
  );
}
