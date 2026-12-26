import { cardLabels, type LayoutChange } from '../../ledger/dashboard';
import { Alert, Pressable, Text, View } from 'react-native';
import { ActionButton, Heading, Icon, openForm, Page } from '../../components/controls';
import { useLedger } from '../../components/ledger-provider';
import { ui } from '../../components/theme';

export default function Settings() {
  const { hidden, toggleVisibility, layout, dashboard } = useLedger();
  function edit(change: LayoutChange) {
    dashboard(change).catch(() => Alert.alert('Could not change the dashboard.'));
  }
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
        <Heading>Dashboard cards</Heading>
        <Text style={ui.caption}>
          Move cards or change their visibility. Your money always shows cash and online together.
        </Text>
        {layout.order.map((card, index) => (
          <View key={card} style={ui.between}>
            <Text style={[ui.label, { flex: 1 }]}>{cardLabels[card]}</Text>
            {(['up', 'down', layout.hidden.includes(card) ? 'show' : 'hide'] as const).map((action) => {
              const disabled =
                (action === 'up' && index === 0) ||
                (action === 'down' && index === layout.order.length - 1) ||
                (action === 'hide' && card === 'personal');
              return (
                <Pressable
                  key={action}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={cardLabels[card] + ' ' + action}
                  style={{ padding: 12, opacity: disabled ? 0.28 : 1 }}
                  onPress={() => edit({ action, card })}
                >
                  <Icon
                    name={
                      action === 'up'
                        ? 'arrow-up'
                        : action === 'down'
                          ? 'arrow-down'
                          : action === 'show'
                            ? 'eye-off-outline'
                            : 'eye-outline'
                    }
                  />
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={ui.card}>
        <Heading>On this device</Heading>
        <Text style={ui.body}>
          VoiceLedger stores entries locally in SQLite. There is no sign-in or sync. Clearing app data or
          uninstalling can erase your ledger.
        </Text>
        <View style={ui.divider} />
        <Heading>Speech and privacy</Heading>
        <Text style={ui.body}>
          VoiceLedger prefers on-device recognition. Other Android speech services may need internet. Use
          offline voices or type and mute replies. Voice commands need confirmation before balances
          change.
        </Text>
      </View>
    </Page>
  );
}
