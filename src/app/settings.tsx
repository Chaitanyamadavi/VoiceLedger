import { Directory, File } from 'expo-file-system';
import { useState } from 'react';
import { router } from 'expo-router';
import { cardLabels, type LayoutChange } from '../ledger/dashboard';
import { Alert, Pressable, Text, View } from 'react-native';
import { ActionButton, Heading, Icon, openForm, Page } from '../components/controls';
import { useLedger } from '../components/ledger-provider';
import { ui } from '../components/theme';

export default function Settings() {
  const { receiver, configure, backup, restore, revision, hidden, toggleVisibility, layout, dashboard } =
    useLedger();
  const [busy, lock] = useState(false);
  async function files(exporting: boolean) {
    lock(true);
    try {
      if (exporting) {
        const dir = await Directory.pickDirectoryAsync();
        const file = dir.createFile('VoiceLedger-' + Date.now() + '.json', 'application/json');
        const json = await backup();
        file.write(json);
        if ((await file.text()) !== json) throw new Error();
        Alert.alert('Backup verified', file.name);
      } else {
        const pick = await File.pickFileAsync({ mimeTypes: 'application/json' });
        if (pick.canceled) return;
        const json = await pick.result.text();
        Alert.alert(
          'Replace your ledger?',
          'All local entries and preferences will be replaced by ' +
            pick.result.name +
            '. Export a current backup first.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Restore',
              style: 'destructive',
              onPress: async () => {
                lock(true);
                try {
                  await restore(json, revision);
                  Alert.alert('Ledger restored');
                } catch {
                  Alert.alert(
                    'Restore failed',
                    'Invalid file or ledger changed. Your data is unchanged.',
                  );
                } finally {
                  lock(false);
                }
              },
            },
          ],
        );
      }
    } catch {
      Alert.alert(
        'File operation cancelled or unavailable',
        'Choose a writable local folder or a VoiceLedger JSON backup.',
      );
    } finally {
      lock(false);
    }
  }
  function edit(change: LayoutChange) {
    dashboard(change).catch(() => Alert.alert('Could not change the dashboard.'));
  }
  return (
    <Page>
      <View style={ui.card}>
        <Heading>Local backup</Heading>
        <Text style={ui.body}>
          Choose a private folder on this device. Backups are plain text and contain all entries, names
          and saved UPI details. Keep them safe.
        </Text>
        <ActionButton title="Export backup" disabled={busy} onPress={() => files(true)} />
        <ActionButton title="Restore backup" disabled={busy} onPress={() => files(false)} />
      </View>
      <View style={ui.card}>
        <Heading>UPI receiving details</Heading>
        <Text style={ui.body}>
          {receiver
            ? receiver.name + ' · ' + receiver.id
            : 'Set your UPI ID and name to collect split payments.'}
        </Text>
        <ActionButton
          title="Configure UPI"
          onPress={() => router.push({ pathname: '/upi', params: { setup: '1' } })}
        />
        {receiver && (
          <ActionButton
            title="Forget receiving details"
            onPress={() => configure(null).catch(() => Alert.alert('Could not clear UPI details'))}
          />
        )}
      </View>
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
