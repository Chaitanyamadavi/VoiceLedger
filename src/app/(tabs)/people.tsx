import { useLanguage } from '../../i18n/preferences';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Debts, WalletRow } from '../../components/balances';
import { ActionButton, Heading, openForm, Page } from '../../components/controls';
import { useLedger } from '../../components/ledger-provider';
import { ui } from '../../components/theme';
import { SELF, summarize, outstanding } from '../../ledger/rules';

export default function People() {
  const { t } = useLanguage();

  const { people, bills, money } = useLedger();
  const { others } = summarize(people);
  const due = outstanding(bills, others.receivable);
  return (
    <Page>
      <Text accessibilityRole="header" style={ui.title}>
        {t('People')}
      </Text>
      <View style={ui.card}>
        <Heading>{t('Outstanding debts')}</Heading>
        <Debts balances={{ ...others, receivable: due.receivable }} />
        {!!due.splitTotal && (
          <>
            <Text style={ui.body}>
              {t('Loans ')}
              {money(others.receivable)}
              {t(' · Split shares ')}
              {money(due.splitTotal)}
            </Text>
            <ActionButton title="Collect split payments" onPress={() => router.navigate('/splits')} />
          </>
        )}
        <Text style={ui.caption}>{t('Debts are tracked separately from the money you hold.')}</Text>
        <ActionButton
          title="Record or settle a loan"
          icon="hand-coin-outline"
          primary
          onPress={() => openForm('lend')}
        />
      </View>
      <View style={ui.card}>
        <WalletRow title="Held for others" balances={others} />
        <ActionButton
          title="Assign ownership"
          icon="account-switch-outline"
          onPress={() => openForm('assign')}
        />
      </View>
      <Heading>{t('By person')}</Heading>
      {people.length === 1 && (
        <Text style={ui.body}>
          {t(
            'Add a person when you record a debt or assign money. Leave the name blank for “Somebody else”.',
          )}
        </Text>
      )}
      {people
        .filter((p) => p.id !== SELF)
        .map((p) => (
          <View key={p.id} style={ui.card}>
            <WalletRow title={p.name} balances={p} />
            <View style={ui.divider} />
            <Debts balances={{ ...p, receivable: p.receivable + (due.byName.get(p.name) ?? 0) }} />
            {!!due.byName.get(p.name) && (
              <Text style={ui.caption}>
                {t('Includes ')}
                {money(due.byName.get(p.name) ?? 0)}
                {t(' from shared bills')}
              </Text>
            )}
          </View>
        ))}
    </Page>
  );
}
