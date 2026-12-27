import { useLanguage } from '../../i18n/preferences';
import { useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import { ActionButton, Heading, Icon, Page } from '../../components/controls';
import { ui, color } from '../../components/theme';
import { ExpenseRow, SpendingSummary, useToday } from '../../components/spending';
import { useLedger } from '../../components/ledger-provider';
import { calendarDate, calendarDays, monthStart, dayLabel } from '../../utils/dates';
import { spending } from '../../ledger/spending';
import { router } from 'expo-router';

export default function Calendar() {
  const { t, locale } = useLanguage();

  const today = useToday();
  const [selected, set] = useState(today);
  const { expenses, otherExpenses } = useLedger();
  const marked = new Set(expenses.map((e) => e.day));
  const data = spending(expenses, { start: selected, end: selected });
  function step(n: number) {
    const next = monthStart(selected, n);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          (n < 0 ? t('Previous') : t('Next')) + (Math.abs(n) === 12 ? t(' year') : t(' month'))
        }
        onPress={() => set(next)}
        style={{ padding: 9 }}
      >
        <Icon
          name={
            n === 1
              ? 'chevron-right'
              : n === -1
                ? 'chevron-left'
                : n === 12
                  ? 'chevron-double-right'
                  : 'chevron-double-left'
          }
        />
      </Pressable>
    );
  }
  return (
    <Page>
      <View style={ui.between}>
        <Text style={ui.title}>{t('Calendar')}</Text>
        <ActionButton title="Today" onPress={() => set(today)} />
      </View>
      <View style={[ui.card, { paddingHorizontal: 6, gap: 5 }]}>
        <View style={[ui.between, { gap: 0 }]}>
          {step(-12)}
          {step(-1)}
          <Text accessibilityLiveRegion="polite" style={[ui.label, { flex: 1, textAlign: 'center' }]}>
            {calendarDate(selected).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
          </Text>
          {step(1)}
          {step(12)}
        </View>
        <View style={{ flexDirection: 'row' }}>
          {(locale === 'hi-IN' ? ['सो', 'मं', 'बु', 'गु', 'शु', 'श', 'र'] : 'MTWTFSS'.split('')).map(
            (d, i) => (
              <Text key={i} style={[ui.caption, { flex: 1, textAlign: 'center' }]}>
                {d}
              </Text>
            ),
          )}
        </View>
        {Array.from({ length: 6 }, (_, w) => (
          <View key={w} style={{ flexDirection: 'row' }}>
            {calendarDays(selected)
              .slice(w * 7, w * 7 + 7)
              .map((day) => {
                const active = day === selected,
                  now = day === today;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={
                      dayLabel(day, locale) +
                      (marked.has(day) ? t(', has expenses') : '') +
                      (now ? ', ' + t('Today') : '')
                    }
                    onPress={() => set(day)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: active ? color.dark : now ? color.mint : 'transparent',
                    }}
                  >
                    <Text
                      style={[
                        ui.label,
                        {
                          color: active
                            ? color.paper
                            : day.slice(0, 7) === selected.slice(0, 7)
                              ? color.ink
                              : color.muted,
                        },
                      ]}
                    >
                      {Number(day.slice(-2))}
                    </Text>
                    <View
                      style={{
                        height: 6,
                        width: 6,
                        borderRadius: 3,
                        backgroundColor: marked.has(day)
                          ? active
                            ? color.lime
                            : color.green
                          : 'transparent',
                      }}
                    />
                  </Pressable>
                );
              })}
          </View>
        ))}
        <Text style={[ui.caption, { textAlign: 'center' }]}>{t('● Days with personal spending')}</Text>
      </View>
      <View style={ui.card}>
        <Heading>{dayLabel(selected, locale)}</Heading>
        <SpendingSummary data={data} />
        {data.items.map((e) => (
          <ExpenseRow key={e.id} entry={e} />
        ))}
        {otherExpenses.some((e) => e.day === selected) && (
          <>
            <Heading>{t('Other people’s money')}</Heading>
            {otherExpenses
              .filter((e) => e.day === selected)
              .map((e) => (
                <ExpenseRow key={e.id} entry={e} />
              ))}
          </>
        )}
        {selected <= today && (
          <ActionButton
            title="Record expense"
            icon="plus"
            onPress={() =>
              router.push({ pathname: '/entry', params: { kind: 'expense', day: selected } })
            }
          />
        )}
        <ActionButton title="Spending analytics" onPress={() => router.push('/analytics')} />
      </View>
    </Page>
  );
}
