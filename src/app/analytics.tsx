import { useLanguage } from '../i18n/preferences';
import { useState } from 'react';
import { View, Text } from 'react-native';
import { Choices, Heading } from '../components/controls';
import { Form, Field, ErrorText } from '../components/form';
import { useLedger } from '../components/ledger-provider';
import { SpendingSummary, useToday } from '../components/spending';
import { color, ui } from '../components/theme';
import { period, validDay, dayLabel } from '../utils/dates';
import { spending } from '../ledger/spending';

function Chart({
  title,
  rows,
  count = false,
}: {
  title: string;
  rows: [string, number][];
  count?: boolean;
}) {
  const { t } = useLanguage();

  const { money, hidden } = useLedger();
  const max = rows.reduce((max, r) => Math.max(max, r[1]), 1);
  return (
    <View style={ui.card}>
      <Heading>{t(title)}</Heading>
      {rows.map(([key, n]) => (
        <View key={key} style={{ gap: 7 }}>
          <View style={ui.between}>
            <Text style={[ui.body, { flex: 1 }]}>{t(key)}</Text>
            <Text style={ui.label}>{count ? n : money(n)}</Text>
          </View>
          {!hidden && (
            <View style={{ backgroundColor: color.mint, borderRadius: 5, height: 9 }}>
              <View
                style={{
                  backgroundColor: count ? color.purple : color.green,
                  borderRadius: 5,
                  height: 9,
                  width: `${(100 * n) / max}%`,
                }}
              />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

export default function Analytics() {
  const { t, locale } = useLanguage();

  const { expenses } = useLedger();
  const today = useToday();
  const [key, set] = useState('this month');
  const [start, from] = useState(period(key, today).start);
  const [end, to] = useState(today);
  const range = key === 'custom' ? { start, end } : period(key, today);
  const data =
    validDay(range.start) && validDay(range.end) && range.start <= range.end
      ? spending(expenses, range)
      : null;
  return (
    <Form>
      <Choices
        items={['today', 'this week', 'this month', 'last month', 'custom'].map((value) => ({
          value,
          title: value[0].toUpperCase() + value.slice(1),
        }))}
        selected={key}
        onChange={set}
      />
      {key === 'custom' && (
        <>
          <Field label="From · YYYY-MM-DD" value={start} set={from} />
          <Field label="Through · YYYY-MM-DD" value={end} set={to} />
        </>
      )}
      {!data ? (
        <ErrorText message="Choose valid dates in order." />
      ) : (
        <>
          <View style={ui.card}>
            <Heading>
              {dayLabel(range.start, locale)} – {dayLabel(range.end, locale)}
            </Heading>
            <SpendingSummary data={data} />
          </View>
          {!!data.items.length && (
            <>
              <Chart
                title="Cash vs online"
                rows={[
                  [t('Cash'), data.cash],
                  [t('Online'), data.online],
                ]}
              />
              <Chart title="By category" rows={data.byCategory.map((c) => [c.name, c.total])} />
              <Chart
                title="Daily spending"
                rows={[...data.days].reverse().map(([day, n]) => [dayLabel(day, locale), n])}
              />
              <Chart
                title="Most frequent · entries"
                count
                rows={data.frequent.map((c) => [c.name, c.count])}
              />
            </>
          )}
        </>
      )}
    </Form>
  );
}
