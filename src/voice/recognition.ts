import type { Locale, Recognition } from './language.ts';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

type Recognizer = Pick<
  typeof ExpoSpeechRecognitionModule,
  | 'addListener'
  | 'isRecognitionAvailable'
  | 'supportsOnDeviceRecognition'
  | 'requestPermissionsAsync'
  | 'start'
  | 'abort'
  | 'stop'
>;
export type Phase = 'idle' | 'requesting' | 'listening' | 'processing';
export type SpeechMode = 'preferred' | 'android' | 'offline-us';
export type ProviderConsent = false | Locale;

export function speechError(code: string) {
  switch (code) {
    case 'not-allowed':
      return 'Microphone permission denied. Enable it in Android settings or type below.';
    case 'network':
      return 'Speech service is offline. Type a command or install an offline language model.';
    case 'language-not-supported':
    case 'language-unavailable':
      return 'The selected speech data is unavailable. Install the offline language in Android settings or type below.';
    case 'no-speech':
    case 'speech-timeout':
      return 'I didn’t hear a complete command. Try again or type below.';
    case 'service-not-allowed':
      return 'No speech recognizer is available. Install or enable Android speech services, or type below.';
    default:
      return 'Voice input failed. Try again or use the text box.';
  }
}

type Callbacks = {
  phase: (value: Phase) => void;
  partial: (text: string) => void;
  final: (text: string, detected?: Locale) => void;
  error: (message: string, missingModel?: boolean) => void;
  allowNetwork: () => Promise<ProviderConsent>;
};

// Own one native listening session. Never dispatch partial, cancelled, late or duplicate results.
export function createRecognizer(
  native: Recognizer | null,
  callbacks: Callbacks,
  androidApi: number,
  recognition: Recognition = 'en-IN',
  preferred: Locale = 'en-IN',
) {
  let active = false;
  let generation = 0;
  let listeners: { remove: () => void }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  function close() {
    active = false;
    generation++;
    clearTimeout(timer);
    for (const listener of listeners) listener.remove();
    listeners = [];
  }
  function cancel() {
    if (!active) return;
    close();
    try {
      native?.abort();
    } catch {
      /* Already inactive. */
    }
    callbacks.phase('idle');
  }
  async function listen(mode: SpeechMode = 'preferred') {
    if (active) return;
    active = true;
    const id = ++generation;
    const valid = () => active && id === generation;
    const fail = (message: string, missingModel = false) => {
      if (!valid()) return;
      cancel();
      callbacks.error(message, missingModel);
    };
    callbacks.phase('requesting');
    try {
      if (!native) return fail(speechError('service-not-allowed'));
      // This native module only constructs the dedicated offline recognizer from API 33.
      const offline = mode !== 'android' && androidApi >= 33 && native.supportsOnDeviceRecognition();
      if (!offline && mode === 'offline-us') return fail(speechError('language-unavailable'));
      if (!offline && !native.isRecognitionAvailable()) return fail(speechError('service-not-allowed'));
      const locale = offline
        ? mode === 'offline-us'
          ? 'en-US'
          : recognition === 'auto'
            ? preferred
            : recognition
        : await callbacks.allowNetwork();
      if (!locale) return fail('Voice input cancelled. Text commands work offline.');
      if (!valid()) return;
      const { granted } = await native.requestPermissionsAsync();
      if (!valid()) return;
      if (!granted) return fail(speechError('not-allowed'));
      const automatic = androidApi >= 34 && recognition === 'auto' && mode !== 'offline-us';
      let detected: Locale | undefined;
      if (automatic)
        listeners.push(
          native.addListener('languagedetection', (event) => {
            if (!valid() || event.confidence < 0.8) return;
            if (/^hi(-|$)/i.test(event.detectedLanguage)) detected = 'hi-IN';
            else if (/^en(-|$)/i.test(event.detectedLanguage))
              detected = event.detectedLanguage.toLowerCase() === 'en-us' ? 'en-US' : 'en-IN';
          }),
        );
      listeners.push(
        native.addListener('result', (event) => {
          if (!valid()) return;
          const text = event.results[0]?.transcript?.trim();
          if (!text) return;
          if (!event.isFinal) {
            callbacks.partial(text);
            return;
          }
          close();
          callbacks.final(text, detected);
        }),
      );
      listeners.push(
        native.addListener('error', (event) => {
          const missing = ['language-not-supported', 'language-unavailable', 'client'].includes(
            event.error,
          );
          fail(speechError(event.error), offline && (missing || automatic));
        }),
      );
      listeners.push(native.addListener('nomatch', () => fail(speechError('no-speech'))));
      listeners.push(native.addListener('end', () => fail(speechError('no-speech'))));
      callbacks.phase('listening');
      timer = setTimeout(() => fail(speechError('speech-timeout')), 30000);
      native.start({
        lang: locale,
        ...(automatic
          ? {
              androidIntentOptions: {
                EXTRA_ENABLE_LANGUAGE_DETECTION: true,
                EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES: ['en-IN', 'en-US', 'hi-IN'],
                EXTRA_ENABLE_LANGUAGE_SWITCH: 'balanced' as const,
                EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES: ['en-IN', 'en-US', 'hi-IN'],
              },
            }
          : {}),
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: offline,
        recordingOptions: { persist: false },
      });
    } catch {
      fail(speechError('client'));
    }
  }
  return {
    listen,
    cancel,
    stop: () => {
      if (active) {
        try {
          native?.stop();
        } catch {
          cancel();
          callbacks.error(speechError('client'));
        }
      }
    },
  };
}
