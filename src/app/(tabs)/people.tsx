import { Text, View } from 'react-native';
import { Debts, WalletRow } from '../../components/balances';
import { ActionButton, Heading, openForm, Page } from '../../components/controls';
import { useLedger } from '../../components/ledger-provider';
import { ui } from '../../components/theme';
import { SELF, summarize } from '../../ledger/rules';

export default function People() {
  const { people } = useLedger();
  const { others } = summarize(people);
  return (
    <Page>
      <Text accessibilityRole="header" style={ui.title}>
        People
      </Text>
      <View style={ui.card}>
        <Heading>Outstanding debts</Heading>
        <Debts balances={others} />
        <Text style={ui.caption}>Debts are tracked separately from the money you hold.</Text>
        <ActionButton
          title="Record or settle a debt"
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
      <Heading>By person</Heading>
      {people.length === 1 && (
        <Text style={ui.body}>
          Add a person when you record a debt or assign money. Leave the name blank for “Somebody else”.
        </Text>
      )}
      {people
        .filter((p) => p.id !== SELF)
        .map((p) => (
          <View key={p.id} style={ui.card}>
            <WalletRow title={p.name} balances={p} />
            <View style={ui.divider} />
            <Debts balances={p} />
          </View>
        ))}
    </Page>
  );
}
