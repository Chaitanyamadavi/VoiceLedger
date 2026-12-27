import { LanguageProvider, useLanguage } from '../i18n/preferences';
import { router, type ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Text, View, Pressable } from 'react-native';
import { ActionButton, Icon } from '../components/controls';
import { LedgerProvider } from '../components/ledger-provider';
import { color, ui } from '../components/theme';
import { migrate } from '../database/migrations';

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { t } = useLanguage();

  return (
    <View style={ui.center}>
      <Text style={ui.heading}>{t('Unable to open VoiceLedger')}</Text>
      <Text style={ui.body}>
        {t('Check device storage and make sure you are using the latest app version.')}
      </Text>
      <ActionButton title="Try again" onPress={retry} />
    </View>
  );
}

function VoiceButton() {
  const { t } = useLanguage();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Voice assistant')}
      hitSlop={12}
      onPress={() => router.push('/assistant')}
    >
      <Icon name="microphone-outline" size={26} />
    </Pressable>
  );
}

export default function Root() {
  return (
    <LanguageProvider>
      <Navigation />
    </LanguageProvider>
  );
}
function Navigation() {
  const { t } = useLanguage();

  return (
    <SQLiteProvider databaseName="voiceledger.db" onInit={migrate}>
      <LedgerProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: color.bg },
            headerTintColor: color.ink,
            headerRight: VoiceButton,
            headerStyle: { backgroundColor: color.bg },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="assistant" options={{ title: t('Assistant'), headerRight: () => null }} />
          <Stack.Screen name="settings" options={{ title: t('Settings') }} />
          <Stack.Screen name="history" options={{ title: t('Transactions') }} />
          <Stack.Screen name="analytics" options={{ title: t('Spending') }} />
          <Stack.Screen name="entry" options={{ title: t('New entry') }} />
          <Stack.Screen name="split" options={{ title: t('Split bill') }} />
          <Stack.Screen name="upi" options={{ title: t('UPI QR') }} />
        </Stack>
      </LedgerProvider>
    </SQLiteProvider>
  );
}
