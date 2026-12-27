import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import * as Speech from 'expo-speech';
import { useLanguage } from '../i18n/preferences';
import { type Recognition, localeNames } from '../voice/language';
import { chooseVoice } from '../voice/replies';
import { Choices, Heading } from './controls';
import { ui } from './theme';

export const automatic = Platform.OS === 'android' && Number(Platform.Version) >= 34;
export function RecognitionChoices({ disabled = false }: { disabled?: boolean }) {
  const { prefs, save, t } = useLanguage();
  const options: Recognition[] = automatic
    ? ['en-IN', 'en-US', 'hi-IN', 'auto']
    : ['en-IN', 'en-US', 'hi-IN'];
  return (
    <View style={ui.section}>
      <Text style={ui.label}>{t('Recognition')}</Text>
      <View pointerEvents={disabled ? 'none' : 'auto'}>
        <Choices
          items={options.map((value) => ({ value, title: localeNames[value] }))}
          selected={!automatic && prefs.recognition === 'auto' ? 'en-IN' : prefs.recognition}
          onChange={(value) => {
            if (!disabled) save({ recognition: value });
          }}
        />
      </View>
    </View>
  );
}
export function Languages() {
  const { prefs, save, t } = useLanguage();
  const [voices, set] = useState<Speech.Voice[]>();
  useEffect(() => {
    Speech.getAvailableVoicesAsync()
      .then(set)
      .catch(() => set([]));
  }, []);
  const available = voices
    ? (['en', 'hi'] as const)
        .filter((lang) => chooseVoice(voices, lang))
        .map((lang) => (lang === 'hi' ? 'हिन्दी' : 'English'))
    : [];
  return (
    <View style={ui.card}>
      <Heading>
        {t('Languages')} · {prefs.ui === 'en' ? 'भाषाएँ' : 'Languages'}
      </Heading>
      <Text style={ui.label}>{t('Interface')}</Text>
      <Choices
        items={[
          { value: 'en', title: 'English / अंग्रेज़ी' },
          { value: 'hi', title: 'हिन्दी' },
        ]}
        selected={prefs.ui}
        onChange={(ui) => save({ ui })}
      />
      <RecognitionChoices />
      <Text style={ui.caption}>
        {t(
          automatic
            ? 'On Android 14 and later, supported providers can switch languages. Choose manually if detection fails.'
            : 'On this Android version, select a recognition language manually.',
        )}
      </Text>
      <Text style={ui.label}>{t('Spoken replies')}</Text>
      <Choices
        items={[
          { value: 'follow', title: 'Follow conversation' },
          { value: 'en', title: 'English / अंग्रेज़ी' },
          { value: 'hi', title: 'हिन्दी' },
        ]}
        selected={prefs.response}
        onChange={(response) => save({ response })}
      />
      <Text style={ui.body}>
        {t('Available voices')} · {voices ? available.join(', ') || t('None found') : t('Checking…')}
      </Text>
      <Text style={ui.caption}>
        {t(
          'Voice input needs an offline language pack. In Android settings, search for Offline speech recognition, then install Hindi or English.',
        )}
      </Text>
      <Text style={ui.caption}>
        {t(
          'For spoken replies, search Android settings for Text-to-speech output, open the engine settings and install voice data. Some voices may need internet.',
        )}
      </Text>
    </View>
  );
}
