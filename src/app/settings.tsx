import { Languages } from '../components/languages';
import { useLanguage } from '../i18n/preferences';
import { Directory, File } from 'expo-file-system';
import { useState } from 'react';
import { router } from 'expo-router';
import { cardLabels, type LayoutChange } from '../ledger/dashboard';
import { Alert, Pressable, Text, View } from 'react-native';
import { ActionButton, Heading, Icon, openForm, Page } from '../components/controls';
import { useLedger } from '../components/ledger-provider';
import { ui } from '../components/theme';

export default function Settings() {
  const { t } = useLanguage();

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
        Alert.alert(t('Backup verified'), file.name);
      } else {
        const pick = await File.pickFileAsync({ mimeTypes: 'application/json' });
        if (pick.canceled) return;
        const json = await pick.result.text();
        Alert.alert(
          t('Replace your ledger?'),
          t('All local entries and preferences will be replaced by ') +
            pick.result.name +
            t('. Export a current backup first.'),
          [
            { text: t('Cancel'), style: 'cancel' },
            {
              text: t('Restore'),
              style: 'destructive',
              onPress: async () => {
                lock(true);
                try {
                  await restore(json, revision);
                  Alert.alert(t('Ledger restored'));
                } catch {
                  Alert.alert(
                    t('Restore failed'),
                    t('Invalid file or ledger changed. Your data is unchanged.'),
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
        t('File operation cancelled or unavailable'),
        t('Choose a writable local folder or a VoiceLedger JSON backup.'),
      );
    } finally {
      lock(false);
    }
  }
  function edit(change: LayoutChange) {
    dashboard(change).catch(() => Alert.alert(t('Could not change the dashboard.')));
  }
  return (
    <Page>
      <Languages />
      <View style={ui.card}>
        <Heading>{t('Local backup')}</Heading>
        <Text style={ui.body}>
          {t(
            'Choose a private folder on this device. Backups are plain text and contain all entries, names and saved UPI details. Keep them safe.',
          )}
        </Text>
        <ActionButton title="Export backup" disabled={busy} onPress={() => files(true)} />
        <ActionButton title="Restore backup" disabled={busy} onPress={() => files(false)} />
      </View>
      <View style={ui.card}>
        <Heading>{t('UPI receiving details')}</Heading>
        <Text style={ui.body}>
          {receiver
            ? receiver.name + ' · ' + receiver.id
            : t('Set your UPI ID and name to collect split payments.')}
        </Text>
        <ActionButton
          title="Configure UPI"
          onPress={() => router.push({ pathname: '/upi', params: { setup: '1' } })}
        />
        {receiver && (
          <ActionButton
            title="Forget receiving details"
            onPress={() => configure(null).catch(() => Alert.alert(t('Could not clear UPI details')))}
          />
        )}
      </View>
      <View style={ui.card}>
        <Heading>{t('Amount visibility')}</Heading>
        <Text style={ui.body}>
          {t('Mask saved amounts on this device. Names, notes and amounts you type remain visible.')}
        </Text>
        <ActionButton
          title={hidden ? 'Show amounts' : 'Hide amounts'}
          icon={hidden ? 'eye-outline' : 'eye-off-outline'}
          onPress={toggleVisibility}
        />
      </View>
      <View style={ui.card}>
        <Heading>{t('Balances · INR')}</Heading>
        <Text style={ui.body}>
          {t('Set the current amount for one owner in cash or online. Use Add money for new income.')}
        </Text>
        <ActionButton title="Set balance" icon="tune" onPress={() => openForm('set')} />
      </View>
      <View style={ui.card}>
        <Heading>{t('Dashboard cards')}</Heading>
        <Text style={ui.caption}>
          {t('Move cards or change their visibility. Your money always shows cash and online together.')}
        </Text>
        {layout.order.map((card, index) => (
          <View key={card} style={ui.between}>
            <Text style={[ui.label, { flex: 1 }]}>{t(cardLabels[card])}</Text>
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
                  accessibilityLabel={t(cardLabels[card]) + ' ' + t(action)}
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
        <Heading>{t('On this device')}</Heading>
        <Text style={ui.body}>
          {t(
            'VoiceLedger stores entries locally in SQLite. There is no sign-in or sync. Clearing app data or uninstalling can erase your ledger.',
          )}
        </Text>
        <View style={ui.divider} />
        <Heading>{t('Speech and privacy')}</Heading>
        <Text style={ui.body}>
          {t(
            'VoiceLedger prefers on-device recognition. Other Android speech services may need internet. Use offline voices or type and mute replies. Voice commands need confirmation before balances change.',
          )}
        </Text>
      </View>
    </Page>
  );
}
