import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Entry } from '../types/ledger';
import { useLanguage } from '../i18n/preferences';
import { useLedger } from './ledger-provider';
import { color, ui } from './theme';
import { Icon } from './controls';
import { LedgerError } from '../utils/money';
import { deletionPrompt } from '../utils/deletion';

export function editExpense(id: number) {
  router.push({ pathname: '/entry', params: { kind: 'expense', editId: String(id) } });
}

export function ExpenseActions({ entry }: { entry: Entry }) {
  const ledger = useLedger();
  const { prefs, t } = useLanguage();
  const restore = entry.undone !== null;
  if (ledger.hidden || entry.kind !== 'expense' || (restore && entry.deletionRoot !== entry.id))
    return null;
  const label = restore ? 'Undo deletion' : 'Delete';

  function confirm() {
    const rows = restore
      ? ledger.deletedExpenses
      : entry.ownerId === 1
        ? ledger.expenses
        : ledger.otherExpenses;
    const expense = rows.find((e) => e.id === entry.id);
    if (!expense) return;
    const action = restore ? ledger.restoreExpense : ledger.deleteExpense;
    Alert.alert(
      t(restore ? 'Restore expense?' : 'Delete expense?'),
      deletionPrompt(expense, restore, prefs.ui === 'hi'),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t(label),
          style: restore ? 'default' : 'destructive',
          onPress: () => {
            action(entry.id, ledger.revision)
              .then((result) => {
                if (!restore)
                  Alert.alert(t('Expense deleted.'), t('You can also undo this in History.'), [
                    { text: t('Done') },
                    {
                      text: t('Undo deletion'),
                      onPress: () => {
                        ledger.restoreExpense(entry.id, result.revision).catch(failed);
                      },
                    },
                  ]);
              })
              .catch(failed);
          },
        },
      ],
    );
  }
  function failed(reason: unknown) {
    Alert.alert(
      t('Could not update your ledger'),
      t(reason instanceof LedgerError ? reason.message : 'Please try again.'),
    );
  }
  const tint = restore ? color.green : color.red;
  return (
    <View style={[ui.row, { flexWrap: 'wrap', gap: 24 }]}>
      {!restore && (
        <Pressable
          accessibilityRole="button"
          onPress={() => editExpense(entry.id)}
          style={[ui.row, { minHeight: 46 }]}
        >
          <Icon name="pencil-outline" size={19} />
          <Text style={ui.link}>{t('Edit')}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" onPress={confirm} style={[ui.row, { minHeight: 46 }]}>
        <Icon name={restore ? 'undo' : 'trash-can-outline'} tint={tint} size={19} />
        <Text style={[ui.link, { color: tint }]}>{t(label)}</Text>
      </Pressable>
    </View>
  );
}
