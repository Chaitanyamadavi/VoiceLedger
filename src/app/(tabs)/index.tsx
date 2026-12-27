import { useLanguage } from '../../i18n/preferences';
import { ExpenseRow, SpendingSummary, useToday } from '../../components/spending';
import { spending } from '../../ledger/spending';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { WalletRow } from '../../components/balances';
import { ActionButton, Heading, Icon, openForm, Page, type SymbolName } from '../../components/controls';
import { useLedger } from '../../components/ledger-provider';
import { color, ui } from '../../components/theme';
import { SELF, summarize } from '../../ledger/rules';

function QuickAction({
  icon,
  title,
  tint,
  bg,
  onPress,
}: {
  icon: SymbolName;
  title: string;
  tint: string;
  bg: string;
  onPress: () => void;
}) {
  const { t } = useLanguage();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(title)}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 8, opacity: pressed ? 0.5 : 1 })}
    >
      <View style={{ backgroundColor: bg, borderRadius: 18, padding: 14 }}>
        <Icon name={icon} tint={tint} size={26} />
      </View>
      <Text style={[ui.label, { fontSize: 13, textAlign: 'center' }]}>{t(title)}</Text>
    </Pressable>
  );
}

export default function Dashboard() {
  const { t } = useLanguage();

  const day = useToday();
  const { expenses, layout, people, hidden, toggleVisibility, money } = useLedger();
  const { personal, others, total, cash, online } = summarize(people);
  const owners = people.filter((p) => p.id !== SELF && (p.cash || p.online));

  return (
    <Page>
      <View style={ui.between}>
        <View style={ui.row}>
          <View style={{ backgroundColor: color.dark, padding: 7, borderRadius: 13 }}>
            <Icon name="waveform" size={24} tint={color.lime} />
          </View>
          <Text accessibilityRole="header" style={[ui.title, { fontSize: 24 }]}>
            VoiceLedger
          </Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('History')}
            style={{ padding: 10 }}
            onPress={() => router.push('/history')}
          >
            <Icon name="history" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Settings')}
            style={{ padding: 10 }}
            onPress={() => router.push('/settings')}
          >
            <Icon name="cog-outline" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('Show amounts') : t('Hide amounts')}
            onPress={toggleVisibility}
            style={{ padding: 12 }}
          >
            <Icon name={hidden ? 'eye-off-outline' : 'eye-outline'} tint={color.ink} size={24} />
          </Pressable>
        </View>
      </View>

      {layout.order
        .filter((card) => !layout.hidden.includes(card))
        .map((card, i) => (
          <View key={card} style={ui.section}>
            {card === 'total' && (
              <View
                style={{
                  backgroundColor: color.dark,
                  padding: 21,
                  borderRadius: 26,
                  gap: 16,
                  overflow: 'hidden',
                }}
              >
                <View style={{ gap: 4 }}>
                  <Text style={[ui.label, { color: '#D3EBE5' }]}>{t('Total money held')}</Text>
                  <Text
                    selectable
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={{ fontSize: 42, color: color.paper, fontWeight: '700', letterSpacing: -1 }}
                  >
                    {money(total)}
                  </Text>
                </View>
                <View style={[ui.divider, { backgroundColor: '#41716C' }]} />
                <View style={[ui.row, { flexWrap: 'wrap' }]}>
                  {(['Cash', 'Online'] as const).map((label) => (
                    <View key={label} style={{ flexGrow: 1, gap: 4 }}>
                      <View style={[ui.row, { gap: 6 }]}>
                        <Icon
                          name={label === 'Cash' ? 'cash' : 'cellphone'}
                          tint={color.lime}
                          size={18}
                        />
                        <Text style={{ fontSize: 14, color: '#D3EBE5' }}>{t(label)}</Text>
                      </View>
                      <Text selectable style={[ui.heading, { color: color.paper, fontSize: 20 }]}>
                        {money(label === 'Cash' ? cash : online)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
            {card === 'personal' && (
              <>
                <View style={ui.card}>
                  <WalletRow title="Your money" balances={personal} personal />
                </View>
                <View style={ui.row}>
                  <View style={{ flex: 1 }}>
                    <ActionButton title="Set balance" icon="tune" onPress={() => openForm('set')} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ActionButton
                      title="Transfer"
                      icon="swap-horizontal"
                      onPress={() => openForm('transfer')}
                    />
                  </View>
                </View>
              </>
            )}
            {card === 'personal' && (
              <View style={ui.card}>
                <Heading>{t('Spent today')}</Heading>
                <SpendingSummary data={spending(expenses, { start: day, end: day })} />
                <ActionButton
                  title="Spending analytics"
                  icon="chart-bar"
                  onPress={() => router.push('/analytics')}
                />
              </View>
            )}
            {card === 'others' && (
              <View style={ui.card}>
                <WalletRow title="Other people’s money" balances={others} />
              </View>
            )}
            {card === 'people' && (
              <View style={ui.section}>
                <View style={ui.between}>
                  <Heading>{t('By person')}</Heading>
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={12}
                    onPress={() => router.navigate('/people')}
                  >
                    <Text style={ui.link}>{t('People & debts')}</Text>
                  </Pressable>
                </View>
                <View style={ui.card}>
                  {owners.length ? (
                    owners.map((p) => <WalletRow key={p.id} title={p.name} balances={p} />)
                  ) : (
                    <Text style={ui.body}>
                      {t(
                        'No money held for others yet. Assign part of an existing balance or add money for someone.',
                      )}
                    </Text>
                  )}
                  <ActionButton
                    title="Assign ownership"
                    icon="account-switch-outline"
                    onPress={() => openForm('assign')}
                  />
                </View>
              </View>
            )}
            {i === 0 && (
              <View style={{ flexDirection: 'row', gap: 4 }}>
                <QuickAction
                  title="Add money"
                  icon="plus"
                  bg={color.mint}
                  tint={color.green}
                  onPress={() => openForm('income')}
                />
                <QuickAction
                  title="Expense"
                  icon="arrow-top-right"
                  bg={color.coral}
                  tint={color.red}
                  onPress={() => openForm('expense')}
                />
                <QuickAction
                  title="Split bill"
                  icon="call-split"
                  bg={color.violet}
                  tint={color.purple}
                  onPress={() => router.navigate('/split')}
                />
                <QuickAction
                  title="UPI QR"
                  icon="qrcode"
                  bg="#F9EECF"
                  tint="#845611"
                  onPress={() => router.navigate('/upi')}
                />
              </View>
            )}
          </View>
        ))}
      <View style={ui.card}>
        <Heading>{t('Recent expenses')}</Heading>
        {expenses.slice(0, 4).map((e) => (
          <ExpenseRow key={e.id} entry={e} />
        ))}
        {!expenses.length && (
          <Text style={ui.body}>{t('Your personal expenses will appear here.')}</Text>
        )}
        <ActionButton title="Full transaction history" onPress={() => router.push('/history')} />
      </View>
    </Page>
  );
}
