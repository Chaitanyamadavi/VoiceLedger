import { useLanguage } from '../i18n/preferences';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { findOwner, SELF, UNNAMED } from '../ledger/rules';
import type { Owner } from '../types/ledger';
import { Choices } from './controls';
import { useLedger } from './ledger-provider';
import { color, ui } from './theme';

export function Form({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={ui.screen}
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[ui.content, { paddingBottom: bottom + 24 }]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Field({
  label,
  value,
  set,
  hint,
  numeric = false,
  maxLength = 60,
}: {
  label: string;
  value: string;
  set: (value: string) => void;
  hint?: string;
  numeric?: boolean;
  maxLength?: number;
}) {
  const { t } = useLanguage();

  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={ui.label}>{t(label)}</Text>
      <TextInput
        accessibilityLabel={t(label)}
        value={value}
        onChangeText={set}
        placeholder={hint ? t(hint) : hint}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholderTextColor={color.muted}
        autoCorrect={false}
        autoCapitalize="none"
        inputMode={numeric ? 'decimal' : 'text'}
        maxLength={maxLength}
        style={[
          ui.field,
          focused && { borderColor: color.green, borderWidth: 2 },
          numeric && { fontSize: 24, fontWeight: '600', minHeight: 62 },
        ]}
      />
    </View>
  );
}

export function OwnerField({
  label,
  value,
  onChange,
  allowSelf = true,
}: {
  label: string;
  value: Owner;
  onChange: (value: Owner) => void;
  allowSelf?: boolean;
}) {
  const { t } = useLanguage();

  const { people } = useLedger();
  const [newName, setNewName] = useState(false);
  const options = people
    .filter((p) => p.id !== SELF || allowSelf)
    .map((p) => ({ title: p.name, value: String(p.id) }));
  const existing = findOwner(people, value);
  if (!people.some((p) => p.name === UNNAMED)) options.push({ title: UNNAMED, value: 'unnamed' });
  options.push({ title: t('+ New person'), value: 'new' });

  return (
    <View style={ui.section}>
      <Text style={ui.label}>{t(label)}</Text>
      <Choices
        items={options}
        selected={newName ? 'new' : existing ? String(existing.id) : 'unnamed'}
        onChange={(key) => {
          setNewName(key === 'new');
          const match = people.find((p) => String(p.id) === key);
          onChange(match?.id === SELF ? null : (match?.name ?? ''));
        }}
      />
      {newName && <Field label="Name (optional)" hint={UNNAMED} value={value ?? ''} set={onChange} />}
      {newName && existing && (
        <Text style={ui.caption}>
          {t('This will use the existing person “')}
          {existing.name}”.
        </Text>
      )}
    </View>
  );
}

export function ErrorText({ message }: { message: string }) {
  const { t } = useLanguage();

  if (!message) return null;
  return (
    <Text selectable accessibilityLiveRegion="assertive" style={[ui.body, { color: color.red }]}>
      {t(message)}
    </Text>
  );
}
