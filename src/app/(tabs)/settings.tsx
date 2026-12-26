import { Text, View } from 'react-native';
import { ActionButton, Heading, openForm, Page } from '../../components/controls';
import { useLedger } from '../../components/ledger-provider';
import { ui } from '../../components/theme';

export default function Settings() {
  const { hidden, toggleVisibility } = useLedger();
  return (
    <Page>
      <Text accessibilityRole="header" style={ui.title}>
        Settings
      </Text>
      <View style={ui.card}>
        <Heading>Amount visibility</Heading>
        <Text style={ui.body}>
          Mask saved amounts on this device. Names, notes and amounts you type remain visible.
        </Text>
        <ActionButton
          title={hidden ? 'Show amounts' : 'Hide amounts'}
          icon={hidden ? 'eye-outline' : 'eye-off-outline'}
          onPress={toggleVisibility}
        />
      </View>
      <View style={ui.card}>
        <Heading>Balances · INR</Heading>
        <Text style={ui.body}>
          Set the current amount for one owner in cash or online. Use Add money for new income.
        </Text>
        <ActionButton title="Set balance" icon="tune" onPress={() => openForm('set')} />
      </View>
      <View style={ui.card}>
        <Heading>On this device</Heading>
        <Text style={ui.body}>
          VoiceLedger stores entries locally in SQLite. There is no sign-in or sync. Clearing app data or
          uninstalling can erase your ledger.
        </Text>
        <View style={ui.divider} />
        <Heading>Coming later</Heading>
        <Text style={ui.body}>
          Voice commands, custom bill shares and group settlements. The microphone is inactive.
        </Text>
      </View>
    </Page>
  );
}
