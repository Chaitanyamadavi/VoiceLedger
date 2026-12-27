import { Alert, FlatList, Text, View } from 'react-native';
import { ActionButton, Icon, openForm } from '../components/controls';
import { useLedger } from '../components/ledger-provider';
import { color, ui } from '../components/theme';
import type { Entry } from '../types/ledger';
import { describe, titles } from '../utils/entries';

const dates = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function Transaction({ entry }: { entry: Entry }) {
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
              ? 'Split receipt'
              : entry.share
                ? 'Split bill'
                : kind === 'income'
                  ? 'Income'
                  : titles[kind]}
          </Text>
        </View>
        <Text selectable style={[ui.heading, { color: tint }]}>
          {prefix}
          {money(amount)}
        </Text>
      </View>
      <Text selectable style={ui.body}>
        {describe(entry, money)}
      </Text>
      {kind === 'expense' && (
        <Text style={ui.label}>
          {entry.description} · {entry.category}
          {entry.share ? ' · Your share ' + money(entry.share) : ''}
        </Text>
      )}
      {!!entry.note && entry.note.toLowerCase() !== entry.description.toLowerCase() && (
        <Text selectable style={ui.label}>
          {entry.note}
        </Text>
      )}
      <Text style={ui.caption}>
        {entry.day} · Logged {dates.format(entry.created)}
      </Text>
      {entry.undone !== null && <Text style={ui.label}>Undone · {dates.format(entry.undone)}</Text>}
    </View>
  );
}

export default function History() {
  const { history, hasMore, loadMore, latest, revision, undo, money } = useLedger();
  function confirmUndo() {
    if (!latest) return;
    Alert.alert(
      'Undo last transaction?',
      titles[latest.kind] + ' · ' + money(latest.amount) + ' · ' + describe(latest, money),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo',
          onPress: () => {
            undo(latest.id, revision).catch(() =>
              Alert.alert('Could not undo. Check the latest entry.'),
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
      data={history}
      keyExtractor={(entry) => String(entry.id)}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={
        <View style={ui.section}>
          <Text accessibilityRole="header" style={ui.title}>
            History
          </Text>
          {latest && <ActionButton title="Undo last transaction" icon="undo" onPress={confirmUndo} />}
        </View>
      }
      renderItem={({ item }) => <Transaction entry={item} />}
      ListEmptyComponent={
        <View style={ui.card}>
          <Text style={ui.heading}>No entries yet</Text>
          <Text style={ui.body}>Start with what you already have in cash or online.</Text>
          <ActionButton title="Set balance" primary onPress={() => openForm('set')} />
        </View>
      }
      ListFooterComponent={
        hasMore ? <ActionButton title="Show older entries" onPress={loadMore} /> : undefined
      }
    />
  );
}
