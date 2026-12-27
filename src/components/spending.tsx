import { useLanguage } from '../i18n/preferences';
import { editExpense, ExpenseActions } from './expense-actions';
import { Pressable, Text, View, AppState } from 'react-native';
import { useState, useEffect } from 'react';
import { dayLabel, localDay } from '../utils/dates';
import { color, ui } from './theme';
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
  const { t } = useLanguage();

  const { money } = useLedger();
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.title}>{money(data.total)}</Text>
      <Text selectable style={ui.body}>
        {t('Cash ')}
        {money(data.cash)}
        {t(' · Online ')}
        {money(data.online)}
      </Text>
      <Text style={ui.caption}>
        {data.items.length}
        {t(' personal ')}
        {t(data.items.length === 1 ? 'expense' : 'expenses')}
        {t(' · your share of splits only')}
      </Text>
    </View>
  );
}

export function ExpenseRow({ entry: e }: { entry: Expense }) {
  const { t, locale } = useLanguage();

  const { money, hidden } = useLedger();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: color.line, paddingTop: 6 }}>
      <Pressable
        accessibilityRole="button"
        disabled={hidden}
        onPress={() => editExpense(e.id)}
        style={{ gap: 5, paddingVertical: 8 }}
      >
        <View style={ui.between}>
          <Text style={[ui.label, { flex: 1 }]}>{e.description}</Text>
          <Text style={ui.heading}>{money(e.spent)}</Text>
        </View>
        <Text style={ui.body}>
          {t(e.category)} · {t(e.bucket)}
          {e.share ? t(' · split') : ''}
        </Text>
        <Text style={ui.caption}>
          {dayLabel(e.day, locale)} ·{' '}
          {new Date(e.created).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}
          {e.ownerId !== 1 ? ' · ' + e.name : ''}
        </Text>
      </Pressable>
      <ExpenseActions entry={e} />
    </View>
  );
}
