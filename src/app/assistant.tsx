import { expenseLabel } from '../utils/deletion';
import type { Conversation } from '../voice/conversation';
import { RecognitionChoices, automatic } from '../components/languages';
import { conversationLanguage, localeNames, type Locale, type Language } from '../voice/language';
import { chooseVoice, spokenMoney, hindiReply } from '../voice/replies';
import { useLanguage } from '../i18n/preferences';
import { Preview } from '../components/preview';
import { requireOptionalNativeModule } from 'expo';
import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import * as Speech from 'expo-speech';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { useCallback, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { ActionButton, Heading, Icon } from '../components/controls';
import { Form } from '../components/form';
import { useLedger } from '../components/ledger-provider';
import { color, ui } from '../components/theme';
import { respond } from '../voice/conversation';
import {
  createRecognizer,
  type Phase,
  type SpeechMode,
  type ProviderConsent,
} from '../voice/recognition';
import { LedgerError } from '../utils/money';

const native =
  process.env.EXPO_OS === 'android'
    ? requireOptionalNativeModule<typeof ExpoSpeechRecognitionModule>('ExpoSpeechRecognition')
    : null;

function allowNetwork(locale: Locale, t: (s: string) => string) {
  return new Promise<ProviderConsent>((resolve) =>
    Alert.alert(
      t('Use Android speech services?') + ' · ' + t(localeNames[locale]),
      t('The Android provider may send this recording over the internet. Allow one recording?'),
      [
        { text: t('Type instead'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('Use once'), onPress: () => resolve(locale) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

const labels: Record<Phase, string> = {
  idle: 'Tap to speak',
  requesting: 'Preparing microphone…',
  listening: 'Listening… tap to finish',
  processing: 'Processing…',
};
const greeting =
  'Ask about your money, record a transaction or split a bill. Changes need your confirmation.';

export default function Assistant() {
  const { t, prefs } = useLanguage();
  const [language, setLanguage] = useState<Language>();
  const [detected, setDetected] = useState<Locale>();
  const recognition = prefs.recognition === 'auto' && !automatic ? 'en-IN' : prefs.recognition;
  const locale: Locale = recognition === 'auto' ? (language === 'hi' ? 'hi-IN' : 'en-IN') : recognition;

  const ledger = useLedger();
  const { assistant, hidden } = ledger;
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState(greeting);
  const [last, setLast] = useState('');
  const [warning, setWarning] = useState('');
  const [missingModel, setMissingModel] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [selection, setSelection] = useState<Conversation['selection']>();
  const [pending, setPending] = useState(false);
  const [spoken, setSpoken] = useState(assistant.get().speak);
  const [playback, setPlayback] = useState('');
  const busy = useRef(false);
  const focused = useRef(false);
  const listener = useRef<ReturnType<typeof createRecognizer> | null>(null);
  const release = usePreventRemove(phase === 'processing');

  const send = useCallback(
    async (input: string, providerLanguage?: Locale) => {
      if (!input.trim() || busy.current || !focused.current) return;
      busy.current = true;
      listener.current?.cancel();
      Keyboard.dismiss();
      setWarning('');
      setMissingModel(false);
      setPlayback('');
      setPhase('processing');
      setDraft('');
      setLast(input);
      try {
        const previous = assistant.get().session;
        const reply = await respond(input, previous, ledger, ledger);
        const lang = conversationLanguage(input, language, providerLanguage);
        setLanguage(lang);
        const spokenLanguage = prefs.response === 'follow' ? lang : prefs.response;
        const hindi = hindiReply(reply, previous);
        if (!focused.current) return;
        assistant.update({ session: reply.session });
        setSelection(reply.session.selection);
        setPending(!!reply.session.pending);
        setMessage(prefs.ui === 'hi' || lang === 'hi' ? hindi : reply.message);
        if (assistant.get().speak && !hidden) {
          try {
            await Speech.stop();
            const voice = chooseVoice(
              await Speech.getAvailableVoicesAsync(),
              spokenLanguage,
              locale === 'en-US',
            );
            if (!voice)
              setWarning(
                'Voice unavailable. Install voice data in Android text-to-speech settings or read the answer above.',
              );
            else if (focused.current && assistant.get().speak)
              Speech.speak(
                spokenMoney(
                  (spokenLanguage === 'hi' ? hindi : reply.message) +
                    ' ' +
                    (reply.spokenChoices?.[spokenLanguage] ?? ''),
                  spokenLanguage,
                ),
                {
                  language: voice.language,
                  voice: voice.identifier,
                  rate: 0.95,
                  onStart: () => setPlayback('Speaking…'),
                  onDone: () => setPlayback('Spoken reply finished'),
                  onStopped: () => setPlayback(''),
                  onError: () => {
                    setPlayback('');
                    setWarning('Spoken reply unavailable. Check Android text-to-speech settings.');
                  },
                },
              );
          } catch {
            setWarning('Text-to-speech unavailable. Your reply is shown above.');
          }
        }
        if (reply.path) {
          if (reply.path === '/upi') assistant.update({ request: reply.request });
          setPhase('idle');
          release();
          if (reply.participant)
            router.replace({ pathname: '/upi', params: { participant: String(reply.participant) } });
          else if (reply.path === '/upi' || reply.path === '/split') router.replace(reply.path);
          else router.navigate(reply.path);
        }
      } catch (error) {
        assistant.update({ session: {} });
        setSelection(undefined);
        setPending(false);
        setMessage(
          error instanceof LedgerError
            ? error.message
            : 'Unable to apply the command. Check History before trying again.',
        );
      } finally {
        busy.current = false;
        setPhase('idle');
      }
    },
    [assistant, hidden, ledger, release, prefs, locale, language],
  );

  async function downloadModel() {
    if (downloading || !native) return;
    setDownloading(true);
    try {
      if (!native.supportsOnDeviceRecognition()) throw new Error();
      const result = await native.androidTriggerOfflineModelDownload({ locale });
      if (result.status === 'download_success') {
        setWarning('Model installed. Tap to speak.');
        setMissingModel(false);
      } else {
        setWarning(
          'Download requested. Follow the Android prompt, then tap to speak when the language is installed.',
        );
      }
    } catch {
      setWarning(
        'Android could not start the download. Check offline speech languages in device settings.',
      );
    } finally {
      setDownloading(false);
    }
  }

  const listen = useCallback(
    async (mode: SpeechMode = 'preferred') => {
      if (busy.current || hidden) return;
      setMissingModel(false);
      setWarning('');
      setDraft('');
      Keyboard.dismiss();
      await Speech.stop().catch(() => {});
      if (!focused.current) return;
      listener.current?.cancel();
      const recognizer = createRecognizer(
        native,
        {
          phase: setPhase,
          partial: setDraft,
          final: (text, detectedLanguage) => {
            setDetected(detectedLanguage);
            void send(text, detectedLanguage);
          },
          allowNetwork: () => allowNetwork(locale, t),
          error: (reason, missing) => {
            setMissingModel(!!missing);
            setDraft('');
            setWarning(reason);
          },
        },
        Number(Platform.Version),
        recognition,
        locale,
      );
      listener.current = recognizer;
      await recognizer.listen(mode);
    },
    [hidden, send, recognition, locale, t],
  );

  // Auto-start only after the in-app microphone press, never from a deep link.
  const initialListen = useRef(listen);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (assistant.get().startMic) {
        assistant.update({ startMic: false });
        void initialListen.current();
      }
      return () => {
        focused.current = false;
        listener.current?.cancel();
        assistant.update({
          session: {
            ...assistant.get().session,
            pending: undefined,
            selection: undefined,
            followUp: undefined,
          },
        });
        void Speech.stop().catch(() => {});
      };
    }, [assistant]),
  );

  if (hidden)
    return (
      <Form>
        <Heading>{t('Amounts are hidden')}</Heading>
        <Text style={ui.body}>{t('Show saved amounts before starting an assistant session.')}</Text>
        <ActionButton title="Show amounts" onPress={ledger.toggleVisibility} />
      </Form>
    );

  return (
    <Form>
      <View style={ui.card}>
        <View style={ui.between}>
          <Heading>VoiceLedger</Heading>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            accessibilityLabel={spoken ? t('Mute spoken answers') : t('Enable spoken answers')}
            onPress={() => {
              assistant.update({ speak: !spoken });
              setSpoken(!spoken);
              setPlayback('');
              void Speech.stop().catch(() => {});
            }}
          >
            <Icon name={spoken ? 'volume-high' : 'volume-off'} size={26} />
          </Pressable>
        </View>
        {!!last && (
          <Text selectable style={ui.caption}>
            {t('You · ')}
            {last}
          </Text>
        )}
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={[ui.body, { color: color.ink, fontSize: 17, lineHeight: 25 }]}
        >
          {t(message)}
        </Text>
        {!!playback && spoken && <Text style={ui.caption}>{t(playback)}</Text>}
        {selection && (
          <View style={{ gap: 8 }}>
            {selection.matches.map((e, i) => (
              <ActionButton
                key={e.id}
                title={i + 1 + '. ' + expenseLabel(e, prefs.ui === 'hi')}
                disabled={phase !== 'idle'}
                onPress={() => void send(String(i + 1))}
              />
            ))}
            <ActionButton
              title="Cancel"
              disabled={phase !== 'idle'}
              onPress={() => void send('Cancel')}
            />
          </View>
        )}
        {pending && (
          <Preview pending={assistant.get().session.pending} change={send} disabled={phase !== 'idle'} />
        )}
        {pending && (
          <View style={ui.row}>
            <View style={{ flex: 1 }}>
              <ActionButton
                title="Cancel"
                disabled={phase !== 'idle'}
                onPress={() => void send('Cancel')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ActionButton
                title="Confirm"
                primary
                disabled={phase !== 'idle'}
                onPress={() => void send('Confirm')}
              />
            </View>
          </View>
        )}
      </View>
      <View style={ui.section}>
        <ActionButton
          icon={phase === 'listening' ? 'stop' : 'microphone'}
          primary
          title={labels[phase]}
          disabled={phase === 'processing' || phase === 'requesting'}
          onPress={() => (phase === 'listening' ? listener.current?.stop() : void listen())}
        />
        {(phase === 'requesting' || phase === 'listening') && (
          <ActionButton
            title="Cancel listening"
            onPress={() => {
              listener.current?.cancel();
              setDraft('');
            }}
          />
        )}
        {!!warning && (
          <Text accessibilityLiveRegion="polite" style={[ui.body, { color: color.red }]}>
            {t(warning)}
          </Text>
        )}
        {missingModel && phase === 'idle' && (
          <>
            <ActionButton
              title={downloading ? 'Requesting download…' : 'Download selected language over internet'}
              disabled={downloading}
              onPress={() => void downloadModel()}
            />
            <ActionButton title="Try English (US) offline" onPress={() => void listen('offline-us')} />
            <ActionButton
              title="Use Android speech service once"
              onPress={() => void listen('android')}
            />
          </>
        )}
        <RecognitionChoices disabled={phase !== 'idle'} />
        {recognition === 'auto' && detected && (
          <Text style={ui.caption}>
            {t('Detected')} · {t(localeNames[detected])}
          </Text>
        )}
        <TextInput
          accessibilityLabel={t('Command')}
          placeholder={t('Type a command')}
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={260}
          editable={phase === 'idle'}
          style={[ui.field, { minHeight: 75 }]}
          placeholderTextColor={color.muted}
        />
        <ActionButton
          title="Send command"
          icon="send-outline"
          disabled={!draft.trim() || phase !== 'idle'}
          onPress={() => void send(draft)}
        />
      </View>
      <Text style={ui.caption}>
        {t(
          'Commands are processed locally. Android speech services may use the internet. You can type and mute replies.',
        )}
      </Text>
      <View style={ui.section}>
        <Heading>{t('Try a command')}</Heading>
        {[
          t('How much money is actually mine?'),
          t('Deduct 200 for petrol from online'),
          t('How much did I spend this week?'),
          t('I paid 1200 online for dinner split with Rahul and Maya'),
          t('Split 1,200 between four people'),
          t('Delete my last expense'),
          t('Move my money to the top'),
          t('Open history'),
        ].map((text) => (
          <Pressable
            accessibilityRole="button"
            key={text}
            disabled={phase !== 'idle'}
            onPress={() => setDraft(text)}
            style={{ paddingVertical: 11 }}
          >
            <Text style={ui.link}>{text}</Text>
          </Pressable>
        ))}
        <ActionButton
          title="Clear conversation"
          disabled={phase !== 'idle'}
          onPress={() => {
            assistant.update({ session: {} });

            assistant.update({ request: undefined });
            setDraft('');
            setLast('');
            setLanguage(undefined);
            setDetected(undefined);
            setMessage(greeting);
            setMissingModel(false);
            setWarning('');
            setPlayback('');
            setSelection(undefined);
            setPending(false);
            void Speech.stop().catch(() => {});
          }}
        />
      </View>
    </Form>
  );
}
