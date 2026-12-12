// The "Vibration" switch in Settings. A device setting, so it lives on the phone, not the server:
// expo-secure-store (already in the app; @react-native-async-storage isn't installed). The web
// has no haptics, so it keeps nothing there. Default on; read once at start-up.

export interface VibrationStore {
  get: () => Promise<string | null>;
  set: (value: string) => Promise<void>;
}

const KEY = 'poststreak.vibration';

function secureStore(): VibrationStore | null {
  try {
    // Required lazily so the web bundle and tests never load the native module
    const { Platform } = require('react-native') as typeof import('react-native');
    if (Platform.OS === 'web') return null;
    const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store');
    return {
      get: () => SecureStore.getItemAsync(KEY),
      set: (v) => SecureStore.setItemAsync(KEY, v),
    };
  } catch {
    return null;
  }
}

let on = true;
let store: VibrationStore | null | undefined;
const listeners = new Set<() => void>();

const getStore = () => (store === undefined ? (store = secureStore()) : store);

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
