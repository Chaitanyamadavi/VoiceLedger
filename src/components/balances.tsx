import { useLanguage } from '../i18n/preferences';
import { Text, View } from 'react-native';
import type { Balances } from '../types/ledger';
import { Icon } from './controls';
import { useLedger } from './ledger-provider';
import { color, ui } from './theme';

export function WalletRow({
  title,
  balances,
  personal = false,
}: {
  title: string;
  balances: Balances;
  personal?: boolean;
}) {
  const { t } = useLanguage();

  const { money } = useLedger();
  const { cash, online } = balances;
  return (
    <View style={{ gap: 6 }}>
      <View style={[ui.between, { flexWrap: 'wrap' }]}>
        <View style={[ui.row, { flexShrink: 1, gap: 7 }]}>
          <Icon
            name={personal ? 'account-outline' : 'account-multiple-outline'}
            tint={personal ? color.green : color.purple}
            size={21}
          />
          <Text style={[ui.label, { flexShrink: 1 }]}>{t(title)}</Text>
        </View>
        <Text selectable style={ui.heading}>
          {money(cash + online)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, paddingLeft: 28 }}>
        <Text selectable style={ui.body}>
          {t('Cash ')}
          {money(cash)}
        </Text>
        <Text selectable style={ui.body}>
          {t('Online ')}
          {money(online)}
        </Text>
      </View>
    </View>
  );
}

export function Debts({ balances }: { balances: Balances }) {
  const { t } = useLanguage();

  const { money } = useLedger();
  return (
    <View style={[ui.row, { flexWrap: 'wrap', gap: 16 }]}>
      {(['receivable', 'payable'] as const).map((bucket) => (
        <View key={bucket} style={{ flexGrow: 1, gap: 4 }}>
          <Text style={ui.body}>{bucket === 'receivable' ? t('Owed to you') : t('You owe')}</Text>
          <Text
            selectable
            style={[ui.heading, { color: bucket === 'receivable' ? color.green : color.red }]}
          >
            {money(balances[bucket])}
          </Text>
        </View>
      ))}
    </View>
  );
}
