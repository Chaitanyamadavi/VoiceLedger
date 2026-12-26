import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Button, Text, View } from 'react-native';
import { createLedger } from '../services/ledger';
import type { Command, Snapshot } from '../types/ledger';
import { rupees } from '../utils/money';
import { color, ui } from './theme';

type State = Snapshot & {
  execute: (command: Command) => Promise<void>;
  toggleVisibility: () => void;
  loadMore: () => void;
  money: (amount: number) => string;
};

const Context = createContext<State | null>(null);

export function useLedger() {
  const value = use(Context);
  if (!value) throw new Error('Ledger unavailable');
  return value;
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const ledger = useMemo(() => createLedger(database), [database]);
  const [data, setData] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    ledger
      .load()
      .then((result) => {
        if (current) setData(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [ledger, attempt]);

  if (!data)
    return (
      <View style={ui.center}>
        {failed ? (
          <>
            <Text style={ui.body}>Could not read your ledger.</Text>
            <Button
              title="Try again"
              onPress={() => {
                setFailed(false);
                setAttempt(attempt + 1);
              }}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading ledger" color={color.green} />
        )}
      </View>
    );

  function refresh(work: Promise<Snapshot>) {
    work.then(setData).catch(() => Alert.alert('Could not update your ledger', 'Please try again.'));
  }

  return (
    <Context.Provider
      value={{
        ...data,
        execute: async (command) => setData(await ledger.execute(command)),
        toggleVisibility: () => refresh(ledger.hideAmounts(!data.hidden)),
        loadMore: () => refresh(ledger.loadMore()),
        money: (value) => (data.hidden ? '••••' : rupees(value)),
      }}
    >
      {children}
    </Context.Provider>
  );
}
