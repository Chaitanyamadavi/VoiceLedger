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

function allowNetwork() {
  return new Promise<ProviderConsent>((resolve) =>
    Alert.alert(
      'Use Android speech services?',
      'Your Android provider may send audio over the internet. Choose a language to allow one recording, or type offline.',
      [
        { text: 'Type instead', style: 'cancel', onPress: () => resolve(false) },
        { text: 'English (US)', onPress: () => resolve('en-US') },
        { text: 'English (India)', onPress: () => resolve('en-IN') },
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
  const ledger = useLedger();
  const { assistant, hidden } = ledger;
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState(greeting);
  const [last, setLast] = useState('');
  const [warning, setWarning] = useState('');
  const [missingModel, setMissingModel] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pending, setPending] = useState(false);
  const [spoken, setSpoken] = useState(assistant.get().speak);
  const [playback, setPlayback] = useState('');
  const busy = useRef(false);
  const focused = useRef(false);
  const listener = useRef<ReturnType<typeof createRecognizer> | null>(null);
  const release = usePreventRemove(phase === 'processing');

  const send = useCallback(
    async (input: string) => {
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
        const reply = await respond(input, assistant.get().session, ledger, ledger);
        if (!focused.current) return;
        assistant.update({ session: reply.session });
        setPending(!!reply.session.pending);
        setMessage(reply.message);
        if (assistant.get().speak && !hidden) {
          try {
            await Speech.stop();
            if (focused.current && assistant.get().speak)
              Speech.speak(
                reply.message.replace(
                  /₹([\d,]+)(?:\.(\d\d))?/g,
                  (_, amount: string, paise?: string) =>
                    amount.replaceAll(',', '') +
                    ' rupees' +
                    (paise ? ' and ' + Number(paise) + ' paise' : ''),
                ),
                {
                  language: 'en-IN',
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
    [assistant, hidden, ledger, release],
  );

  async function downloadEnglish() {
    if (downloading || !native) return;
    setDownloading(true);
    try {
      if (!native.supportsOnDeviceRecognition()) throw new Error();
      const result = await native.androidTriggerOfflineModelDownload({ locale: 'en-IN' });
      if (result.status === 'download_success') {
        setWarning('English (India) is ready. Tap to speak.');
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
          final: (text) => void send(text),
          allowNetwork,
          error: (reason, missing) => {
            setMissingModel(!!missing);
            setDraft('');
            setWarning(reason);
          },
        },
        Number(Platform.Version),
      );
      listener.current = recognizer;
      await recognizer.listen(mode);
    },
    [hidden, send],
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
          session: { ...assistant.get().session, pending: undefined, followUp: undefined },
        });
        void Speech.stop().catch(() => {});
      };
    }, [assistant]),
  );

  if (hidden)
    return (
      <Form>
        <Heading>Amounts are hidden</Heading>
        <Text style={ui.body}>Show saved amounts before starting an assistant session.</Text>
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
            accessibilityLabel={spoken ? 'Mute spoken answers' : 'Enable spoken answers'}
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
            You · {last}
          </Text>
        )}
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={[ui.body, { color: color.ink, fontSize: 17, lineHeight: 25 }]}
        >
          {message}
        </Text>
        {!!playback && spoken && <Text style={ui.caption}>{playback}</Text>}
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
            {warning}
          </Text>
        )}
        {missingModel && phase === 'idle' && (
          <>
            <ActionButton
              title={downloading ? 'Requesting download…' : 'Download English (India) over internet'}
              disabled={downloading}
              onPress={() => void downloadEnglish()}
            />
            <ActionButton title="Try English (US) offline" onPress={() => void listen('offline-us')} />
            <ActionButton
              title="Use Android speech service once"
              onPress={() => void listen('android')}
            />
          </>
        )}
        <TextInput
          accessibilityLabel="Command"
          placeholder="Type a command"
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
        English (India) · Commands are parsed locally. Android speech services may need internet. Use
        offline voices in device settings, or mute spoken replies.
      </Text>
      <View style={ui.section}>
        <Heading>Try a command</Heading>
        {[
          'How much money is actually mine?',
          'Deduct 200 for petrol from online',
          'How much did I spend this week?',
          'I paid 1200 online for dinner split with Rahul and Maya',
          'Split 1,200 between four people',
          'Move my money to the top',
          'Open history',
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
            setMessage(greeting);
            setMissingModel(false);
            setWarning('');
            setPlayback('');
            setPending(false);
            void Speech.stop().catch(() => {});
          }}
        />
      </View>
    </Form>
  );
}
