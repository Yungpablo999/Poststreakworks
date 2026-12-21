import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LOOK_NAMES, getLook, getMode, setLook, subscribeLook, subscribeMode, takeLookChange, type Look } from './appearance';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { Text } from '../components/ui/AppText';
import { THEME_SWITCH } from '../config/designMode';

/**
 * The app, following the phone's light/dark setting and the chosen look
 * (Classic or Studio). Changing either redraws the whole app (App keeps the
 * current screen, see `kept`), so every screen picks up its styles. The
 * round look button (Light → Dark → Studio) is a review tool: it shows in design
 * mode, or with EXPO_PUBLIC_THEME_SWITCH=1.
 */
export function ThemedRoot({ App }: { App: React.ComponentType }) {
  const [mode, setModeState] = useState(getMode());
  const [look, setLookState] = useState(getLook());
  const [note, setNote] = useState<{ from: Look; to: Look } | null>(null);
  useEffect(() => subscribeMode(setModeState), []);
  useEffect(
    () =>
      subscribeLook((next) => {
        setLookState(next);
        // Switched by the creator (not the saved look loading at startup): say so, with Undo
        setNote(takeLookChange());
      }),
    [],
  );
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  return (
    <View style={{ flex: 1 }}>
      <App key={`${look}-${mode}`} />
      {THEME_SWITCH ? <ThemeSwitch key={`switch-${look}-${mode}`} /> : null}
      {note ? (
        <View key={`note-${look}-${mode}`} pointerEvents="box-none" style={styles.layer}>
          <View style={styles.note} accessibilityLiveRegion="polite">
            <Text style={styles.noteText}>{LOOK_NAMES[note.to]} look on</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Undo, back to ${LOOK_NAMES[note.from]}`}
              hitSlop={10}
              onPress={() => {
                setLook(note.from);
                setNote(null);
              }}
            >
              <Text style={styles.undo}>Undo</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, bottom: 32, alignItems: 'center', zIndex: 10000 },
  note: {
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999,
    backgroundColor: '#171420',
    shadowColor: '#171420', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  noteText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  undo: { fontSize: 14, fontWeight: '800', color: '#B9A8FF' },
});
