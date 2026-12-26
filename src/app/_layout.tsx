import type { ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { ActionButton } from '../components/controls';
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

export default function Root() {
  return (
    <SQLiteProvider databaseName="voiceledger.db" onInit={migrate}>
      <LedgerProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: color.bg },
            headerTintColor: color.ink,
            headerStyle: { backgroundColor: color.bg },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="entry" options={{ title: 'New entry' }} />
          <Stack.Screen name="split" options={{ title: 'Split bill' }} />
          <Stack.Screen name="upi" options={{ title: 'UPI QR' }} />
        </Stack>
      </LedgerProvider>
    </SQLiteProvider>
  );
}
