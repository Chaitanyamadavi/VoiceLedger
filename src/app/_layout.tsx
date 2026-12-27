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
  return (
    <View style={ui.center}>
      <Text style={ui.heading}>Unable to open VoiceLedger</Text>
      <Text style={ui.body}>
        Check device storage and make sure you are using the latest app version.
      </Text>
      <ActionButton title="Try again" onPress={retry} />
    </View>
  );
}

function VoiceButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Voice assistant"
      hitSlop={12}
      onPress={() => router.push('/assistant')}
    >
      <Icon name="microphone-outline" size={26} />
    </Pressable>
  );
}

export default function Root() {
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
          <Stack.Screen name="assistant" options={{ title: 'Assistant', headerRight: () => null }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="history" options={{ title: 'Transactions' }} />
          <Stack.Screen name="analytics" options={{ title: 'Spending' }} />
          <Stack.Screen name="entry" options={{ title: 'New entry' }} />
          <Stack.Screen name="split" options={{ title: 'Split bill' }} />
          <Stack.Screen name="upi" options={{ title: 'UPI QR' }} />
        </Stack>
      </LedgerProvider>
    </SQLiteProvider>
  );
}
