import { router } from 'expo-router';
import { Pressable, Text, View, AppState } from 'react-native';
import { useState, useEffect } from 'react';
import { dayLabel, localDay } from '../utils/dates';
import { ui } from './theme';
import { useLedger } from './ledger-provider';
import type { Expense } from '../types/ledger';

export function useToday() {
  const [day, set] = useState(localDay);
  useEffect(() => {
    const update = () => set(localDay());
    const watch = AppState.addEventListener('change', update);
    const timer = setInterval(update, 30000);
    return () => {
      watch.remove();
      clearInterval(timer);
    };
  }, []);
  return day;
}
export function SpendingSummary({
  data,
}: {
  data: { total: number; cash: number; online: number; items: Expense[] };
}) {
  const { money } = useLedger();
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.title}>{money(data.total)}</Text>
      <Text selectable style={ui.body}>
        Cash {money(data.cash)} · Online {money(data.online)}
      </Text>
      <Text style={ui.caption}>
        {data.items.length} personal {data.items.length === 1 ? 'expense' : 'expenses'} · your share of
        splits only
      </Text>
    </View>
  );
}

export function ExpenseRow({ entry: e }: { entry: Expense }) {
  const { money, hidden } = useLedger();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={hidden}
      onPress={() =>
        router.push({ pathname: '/entry', params: { kind: 'expense', editId: String(e.id) } })
      }
      style={{ gap: 5, paddingVertical: 8 }}
    >
      <View style={ui.between}>
        <Text style={[ui.label, { flex: 1 }]}>{e.description}</Text>
        <Text style={ui.heading}>{money(e.spent)}</Text>
      </View>
      <Text style={ui.body}>
        {e.category} · {e.bucket}
        {e.share ? ' · split' : ''}
      </Text>
      <Text style={ui.caption}>
        {dayLabel(e.day)} ·{' '}
        {new Date(e.created).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
        {hidden ? '' : '   ·   Edit'}
      </Text>
    </Pressable>
  );
}
