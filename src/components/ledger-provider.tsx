import { useLanguage } from '../i18n/preferences';
import type { Conversation } from '../voice/conversation';
import type { LayoutChange } from '../ledger/dashboard';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Button, Text, View } from 'react-native';
import { createLedger } from '../services/ledger';
import type { Command, Snapshot } from '../types/ledger';
import { rupees } from '../utils/money';
import { color, ui } from './theme';

type AssistantState = {
  session: Conversation;
  speak: boolean;
  startMic: boolean;
  request?: number;
};

function createAssistantSession() {
  let state: AssistantState = { session: {}, speak: true, startMic: false };
  return {
    get: () => state,
    update: (patch: Partial<AssistantState>) => {
      state = { ...state, ...patch };
    },
  };
}

type State = Snapshot &
  Pick<
    ReturnType<typeof createLedger>,
    'configure' | 'backup' | 'restore' | 'deleteExpense' | 'restoreExpense'
  > & {
    execute: (command: Command, expected?: number) => Promise<Snapshot>;
    undo: (id: number, expected: number) => Promise<Snapshot>;
    dashboard: (change: LayoutChange) => Promise<Snapshot>;
    assistant: ReturnType<typeof createAssistantSession>;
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
  const { t } = useLanguage();

  const [assistant] = useState(createAssistantSession);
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
            <Text style={ui.body}>{t('Could not read your ledger.')}</Text>
            <Button
              title="Try again"
              onPress={() => {
                setFailed(false);
                setAttempt(attempt + 1);
              }}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel={t('Loading ledger')} color={color.green} />
        )}
      </View>
    );

  async function apply(work: Promise<Snapshot>) {
    const result = await work;
    setData(result);
    return result;
  }

  function refresh(work: Promise<Snapshot>) {
    work
      .then(setData)
      .catch(() => Alert.alert(t('Could not update your ledger'), t('Please try again.')));
  }

  return (
    <Context.Provider
      value={{
        ...data,
        assistant,
        configure: (r) => apply(ledger.configure(r)),
        backup: ledger.backup,
        restore: async (json, expected) => {
          const result = await apply(ledger.restore(json, expected));
          assistant.update({ session: {}, request: undefined });
          return result;
        },
        execute: (command, expected) => apply(ledger.execute(command, expected)),
        deleteExpense: (id, expected) => apply(ledger.deleteExpense(id, expected)),
        restoreExpense: (id, expected) => apply(ledger.restoreExpense(id, expected)),
        undo: (id, expected) => apply(ledger.undo(id, expected)),
        dashboard: (change) => apply(ledger.dashboard(change)),
        toggleVisibility: () => refresh(ledger.hideAmounts(!data.hidden)),
        loadMore: () => refresh(ledger.loadMore()),
        money: (value) => (data.hidden ? '••••' : rupees(value)),
      }}
    >
      {children}
    </Context.Provider>
  );
}
