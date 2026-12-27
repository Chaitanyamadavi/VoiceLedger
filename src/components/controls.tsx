import { useLanguage } from '../i18n/preferences';
import Material from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { Kind } from '../types/ledger';
import { color, ui } from './theme';

export type SymbolName = ComponentProps<typeof Material>['name'];
export function Icon({
  name,
  tint = color.green,
  size = 22,
}: {
  name: SymbolName;
  tint?: string;
  size?: number;
}) {
  return (
    <Material importantForAccessibility="no" accessible={false} name={name} color={tint} size={size} />
  );
}

export function openForm(kind: Kind) {
  router.navigate({ pathname: '/entry', params: { kind } });
}

export function Page({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {children}
    </ScrollView>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={ui.heading}>
      {children}
    </Text>
  );
}

type Action = {
  title: string;
  onPress: () => void;
  icon?: SymbolName;
  primary?: boolean;
  disabled?: boolean;
};
export function ActionButton({ title, onPress, icon, primary, disabled }: Action) {
  const { t } = useLanguage();

  const tint = primary ? color.paper : color.green;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        ui.button,
        {
          backgroundColor: primary ? color.green : color.mint,
          opacity: pressed || disabled ? 0.6 : 1,
        },
      ]}
    >
      {icon && <Icon name={icon} tint={tint} size={20} />}
      <Text style={[ui.label, { color: tint, flexShrink: 1, textAlign: 'center' }]}>{t(title)}</Text>
    </Pressable>
  );
}

export function Choices<T extends string>({
  items,
  selected,
  onChange,
}: {
  items: { value: T; title: string }[];
  selected: T;
  onChange: (value: T) => void;
}) {
  const { t } = useLanguage();

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(({ title, value }) => {
        const active = selected === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(value)}
            style={[
              ui.button,
              {
                minHeight: 48,
                borderWidth: 1,
                backgroundColor: active ? color.dark : color.paper,
                borderColor: active ? color.dark : '#ADBFBB',
              },
            ]}
          >
            {active && <Icon name="check" tint={color.lime} size={17} />}
            <Text style={[ui.label, { color: active ? color.paper : color.ink, flexShrink: 1 }]}>
              {t(title)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
