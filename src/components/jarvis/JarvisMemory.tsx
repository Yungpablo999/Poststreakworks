import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { memoryApi, memoryLabel, type Memory } from '../../api/memory';
import { ds } from '../../theme/colors';
import { Text } from '../ui/AppText';

// Settings row: what Jarvis remembers about the creator, and a way to make him forget it.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
const LOAD_ERROR = "Couldn't load this. Try again.";
const FORGET_ERROR = "Couldn't forget that. Try again.";

export function JarvisMemory() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Memory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

  const run = async (work: () => Promise<void>, message: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => {
    setSure(false);
    setOpen(!open);
    if (!open) void run(async () => setItems(await memoryApi.list()), LOAD_ERROR);
  };
  const forget = (key: string) =>
    run(async () => {
      await memoryApi.forget(key);
      setItems((all) => (all ?? []).filter((m) => m.key !== key));
    }, FORGET_ERROR);
  const forgetAll = () => {
    if (!sure) return setSure(true);
    setSure(false);
    void run(async () => {
      await memoryApi.forgetAll();
      setItems([]);
    }, FORGET_ERROR);
  };

  return (
    <View>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel="What Jarvis remembers" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.row, pointer, pressed && { opacity: 0.7 }]}>
        <View style={styles.flex}>
          <Text style={styles.title}>What Jarvis remembers</Text>
          <Text style={styles.body}>Things you told him in chat. See them, or make him forget</Text>
        </View>
        {busy ? <ActivityIndicator color={ds.purple} /> : null}
      </Pressable>
      {open ? (
        <View style={styles.list}>
          {items?.map((m) => (
            <View key={m.key} style={styles.item}>
              <View style={styles.flex}>
                <Text style={styles.key}>{memoryLabel(m.key)}</Text>
                <Text style={styles.body}>{m.value}</Text>
              </View>
              <Pressable onPress={() => void forget(m.key)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Forget: ${memoryLabel(m.key)}`} style={[styles.action, pointer]}>
                <Text style={styles.actionText}>Forget</Text>
              </Pressable>
            </View>
          ))}
          {items?.length === 0 ? <Text style={styles.body}>Nothing yet.</Text> : null}
          {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
          {items && items.length > 0 ? (
            <Pressable onPress={forgetAll} hitSlop={8} accessibilityRole="button" accessibilityLabel={sure ? 'Yes, forget everything' : 'Forget everything'} style={[styles.action, pointer]}>
              <Text style={[styles.actionText, sure && { color: '#B91C1C' }]}>{sure ? 'Yes, forget everything' : 'Forget everything'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  title: { fontSize: 15, fontWeight: '800', color: ds.ink },
  body: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: ds.text3, marginTop: 2 },
  list: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  key: { fontSize: 13.5, fontWeight: '700', color: ds.ink },
  action: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700', color: ds.purple },
  error: { fontSize: 12.5, color: '#B91C1C' },
});
