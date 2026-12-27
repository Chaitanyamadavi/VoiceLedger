import { useState } from 'react';
import { ExpenseActions } from '../components/expense-actions';
import { useLanguage } from '../i18n/preferences';
import { Alert, FlatList, Text, View } from 'react-native';
import { ActionButton, Icon, openForm } from '../components/controls';
import { useLedger } from '../components/ledger-provider';
import { color, ui } from '../components/theme';
import type { Entry } from '../types/ledger';
import { describe, titles } from '../utils/entries';

const dateFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const english = dateFormat('en-IN'),
  hindi = dateFormat('hi-IN');
function Transaction({ entry }: { entry: Entry }) {
  const { t, locale } = useLanguage();
  const dates = locale === 'hi-IN' ? hindi : english;

  const { money } = useLedger();
  const { kind, amount } = entry;
  const incoming = ['income', 'borrow', 'collect'].includes(kind);
  const outgoing = ['expense', 'lend', 'repay'].includes(kind);
  const tint = incoming ? color.green : outgoing ? color.red : color.purple;
  const prefix = incoming ? '+' : outgoing ? '−' : '';
  return (
    <View style={[ui.card, { gap: 6 }]}>
      <View style={[ui.between, { flexWrap: 'wrap' }]}>
        <View style={[ui.row, { gap: 7, flexShrink: 1 }]}>
          <Icon
            tint={tint}
            name={incoming ? 'arrow-bottom-left' : outgoing ? 'arrow-top-right' : 'swap-horizontal'}
          />
          <Text style={[ui.label, { flexShrink: 1 }]}>
            {entry.settlement
              ? t('Split receipt')
              : entry.share
                ? t('Split bill')
                : kind === 'income'
                  ? t('Income')
                  : t(titles[kind])}
          </Text>
        </View>
        <Text selectable style={[ui.heading, { color: tint }]}>
          {prefix}
          {money(amount)}
        </Text>
      </View>
      <Text selectable style={ui.body}>
        {describe(entry, money, t)}
      </Text>
      {kind === 'expense' && (
        <Text style={ui.label}>
          {entry.description} · {t(entry.category)}
          {entry.share ? t(' · Your share ') + money(entry.share) : ''}
        </Text>
      )}
      {!!entry.note && entry.note.toLowerCase() !== entry.description.toLowerCase() && (
        <Text selectable style={ui.label}>
          {entry.note}
        </Text>
      )}
      <Text style={ui.caption}>
        {entry.day}
        {t(' · Logged ')}
        {dates.format(entry.created)}
      </Text>
      {entry.undone !== null && (
        <Text style={ui.label}>
          {t(entry.deletionRoot ? 'Deleted · ' : 'Undone · ')}
          {dates.format(entry.undone)}
        </Text>
      )}
      <ExpenseActions entry={entry} />
    </View>
  );
}

export default function History() {
  const { t } = useLanguage();

  const [deletedOnly, showDeleted] = useState(false);
  const { history, deletedExpenses, hasMore, loadMore, latest, revision, undo, money } = useLedger();
  function confirmUndo() {
    if (!latest) return;
    Alert.alert(
      t('Undo last transaction?'),
      t(titles[latest.kind]) + ' · ' + money(latest.amount) + ' · ' + describe(latest, money, t),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Undo'),
          onPress: () => {
            undo(latest.id, revision).catch(() =>
              Alert.alert(t('Could not undo. Check the latest entry.')),
            );
          },
        },
      ],
    );
  }
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[ui.content, { gap: 12 }]}
      data={deletedOnly ? deletedExpenses : history}
      keyExtractor={(entry) => String(entry.id)}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={
        <View style={ui.section}>
          <Text accessibilityRole="header" style={ui.title}>
            {t('History')}
          </Text>
          {(deletedOnly || deletedExpenses.length > 0) && (
            <ActionButton
              title={deletedOnly ? 'All transactions' : 'Deleted expenses'}
              icon={deletedOnly ? 'history' : 'trash-can-outline'}
              onPress={() => showDeleted(!deletedOnly)}
            />
          )}
          {!deletedOnly && latest && (
            <ActionButton title="Undo last transaction" icon="undo" onPress={confirmUndo} />
          )}
        </View>
      }
      renderItem={({ item }) => <Transaction entry={item} />}
      ListEmptyComponent={
        deletedOnly ? (
          <Text style={ui.body}>{t('No deleted expenses.')}</Text>
        ) : (
          <View style={ui.card}>
            <Text style={ui.heading}>{t('No entries yet')}</Text>
            <Text style={ui.body}>{t('Start with what you already have in cash or online.')}</Text>
            <ActionButton title="Set balance" primary onPress={() => openForm('set')} />
          </View>
        )
      }
      ListFooterComponent={
        !deletedOnly && hasMore ? (
          <ActionButton title="Show older entries" onPress={loadMore} />
        ) : undefined
      }
    />
  );
}
