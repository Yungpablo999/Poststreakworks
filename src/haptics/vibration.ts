// The "Vibration" switch in Settings. A device setting, so it lives on the phone, not the server:
// AsyncStorage, like the app's other on-device choices (config/consent, config/reminders). The web
// has no haptics, so it keeps nothing there. Default on; read once at start-up.

export interface VibrationStore {
  get: () => Promise<string | null>;
  set: (value: string) => Promise<void>;
}

const KEY = 'poststreak.vibration';

function deviceStore(): VibrationStore | null {
  try {
    // Required lazily so the web bundle and tests never load the native module
    const { Platform } = require('react-native') as typeof import('react-native');
    if (Platform.OS === 'web') return null;
    const AsyncStorage = (require('@react-native-async-storage/async-storage') as typeof import('@react-native-async-storage/async-storage')).default;
    return {
      get: () => AsyncStorage.getItem(KEY),
      set: (v) => AsyncStorage.setItem(KEY, v),
    };
  } catch {
    return null;
  }
}

let on = true;
let store: VibrationStore | null | undefined;
const listeners = new Set<() => void>();

const getStore = () => (store === undefined ? (store = deviceStore()) : store);

/** Tests swap the storage */
export function setVibrationStoreForTests(s: VibrationStore | null): void {
  store = s;
  on = true;
}

export function isVibrationOn(): boolean {
  return on;
}

function emit() {
  listeners.forEach((l) => l());
}

/** Reads the saved choice. Never throws: unreadable storage keeps vibration on. */
export async function loadVibration(): Promise<boolean> {
  try {
    const saved = await getStore()?.get();
    if (saved === 'off' || saved === 'on') {
      on = saved === 'on';
      emit();
    }
  } catch {
    // keep the default
  }
  return on;
}

/** Applies the choice at once and saves it. Resolves false if it could not be saved (it still applies for this session). */
export async function setVibration(next: boolean): Promise<boolean> {
  on = next;
  emit();
  try {
    await getStore()?.set(next ? 'on' : 'off');
    return true;
  } catch {
    return false;
  }
}

export function subscribeVibration(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
