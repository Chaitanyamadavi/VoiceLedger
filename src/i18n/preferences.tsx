import { createContext, use, useState, type ReactNode } from 'react';
import { Alert } from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import { defaults, preferences, type Preferences } from '../voice/language';
import { hi } from './hindi';

const key = 'voiceledger.language.v1';
const english = (s: string) => s;
const Context = createContext({ prefs: defaults, save: (_patch: Partial<Preferences>) => {} });
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [prefs, set] = useState(() => {
    try {
      return preferences(Storage.getItemSync(key));
    } catch {
      return defaults;
    }
  });
  function save(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    try {
      Storage.setItemSync(key, JSON.stringify(next));
      set(next);
    } catch {
      Alert.alert((prefs.ui === 'hi' ? hi : english)('Language settings could not be saved.'));
    }
  }
  return <Context.Provider value={{ prefs, save }}>{children}</Context.Provider>;
}
export function useLanguage() {
  const { prefs, save } = use(Context);
  const t = prefs.ui === 'hi' ? hi : english;
  return { prefs, save, t, locale: prefs.ui === 'hi' ? 'hi-IN' : 'en-IN' };
}
