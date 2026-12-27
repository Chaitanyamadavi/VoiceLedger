import { useLanguage } from '../../i18n/preferences';
import { useLedger } from '../../components/ledger-provider';
import { router, usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type SymbolName } from '../../components/controls';
import { color } from '../../components/theme';

export default function Navigation() {
  const { t } = useLanguage();

  const { assistant } = useLedger();
  const path = usePathname();
  function tab(href: string, title: string, icon: SymbolName) {
    const active = href === path;
    const tint = active ? color.green : color.muted;
    return (
      <TabTrigger
        name={title.toLowerCase()}
        href={href}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={t(title)}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 60, gap: 3 }}
      >
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 3,
            borderRadius: 18,
            backgroundColor: active ? color.mint : 'transparent',
          }}
        >
          <Icon name={icon} size={23} tint={tint} />
        </View>
        <Text
          style={{ fontSize: 12, fontWeight: active ? '700' : '500', color: tint, textAlign: 'center' }}
        >
          {t(title)}
        </Text>
      </TabTrigger>
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color.paper }}>
      <Tabs>
        <TabSlot style={{ flex: 1 }} />
        <TabList
          style={{
            backgroundColor: color.paper,
            borderTopWidth: 1,
            borderTopColor: color.line,
            alignItems: 'center',
            paddingVertical: 6,
          }}
        >
          {tab('/', 'Home', 'home-variant-outline')}
          {tab('/calendar', 'Calendar', 'calendar-month-outline')}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Speak or type a command')}
            onPress={() => {
              assistant.update({ startMic: true });
              router.navigate('/assistant');
            }}
            style={{ alignItems: 'center', gap: 2, minWidth: 56 }}
          >
            <View style={{ backgroundColor: color.dark, borderRadius: 25, padding: 11 }}>
              <Icon name="microphone-outline" size={26} tint={color.lime} />
            </View>
            <Text style={{ color: color.green, fontSize: 11, fontWeight: '700' }}>{t('Speak')}</Text>
          </Pressable>
          {tab('/splits', 'Splits', 'call-split')}
          {tab('/people', 'People', 'account-multiple-outline')}
        </TabList>
      </Tabs>
    </SafeAreaView>
  );
}
