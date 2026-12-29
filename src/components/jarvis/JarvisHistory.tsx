import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';
import { deleteSavedChat, openSavedChat, resetJarvis, toggleHistory, useJarvisChat, whenText } from '../../jarvis/chat';

// The creator's saved chats, over the current one: open, delete (asks once), or start a new one.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;

export function JarvisHistory() {
  const { history, chatId } = useJarvisChat();
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <Text style={styles.title}>Your chats</Text>
        <Pressable onPress={resetJarvis} accessibilityRole="button" style={({ pressed }) => [styles.new, pointer, pressed && styles.pressed]}>
          <Text style={styles.newText}>New chat</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.fill} contentContainerStyle={styles.list}>
        {history.error ? (
          <Pressable onPress={() => toggleHistory(true)} accessibilityRole="button" style={pointer}>
            <Text style={styles.note}>{history.error}</Text>
          </Pressable>
        ) : null}
        {history.loading && history.chats.length === 0 ? <ActivityIndicator color={ds.purple} /> : null}
        {!history.loading && !history.error && history.chats.length === 0 ? <Text style={styles.note}>Chats you have with Jarvis are kept here.</Text> : null}
        {history.chats.map((c) => (
          <View key={c.id} style={[styles.row, c.id === chatId && styles.rowOn]}>
            <Pressable onPress={() => void openSavedChat(c.id)} accessibilityRole="button" accessibilityLabel={`Open chat: ${c.title}`} style={({ pressed }) => [styles.open, pointer, pressed && styles.pressed]}>
              <Text style={styles.name} numberOfLines={2}>{c.title}</Text>
              <Text style={styles.when}>{whenText(c.updated_at)}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (confirming !== c.id) return setConfirming(c.id);
                setConfirming(null);
                void deleteSavedChat(c.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={confirming === c.id ? `Delete ${c.title} for good` : `Delete chat: ${c.title}`}
              style={({ pressed }) => [styles.delete, pointer, pressed && styles.pressed]}
            >
              <Text style={[styles.deleteText, confirming === c.id && styles.deleteSure]}>{confirming === c.id ? 'Delete for good?' : 'Delete'}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14 },
  title: { fontSize: 18, fontWeight: '800', color: ds.ink },
  new: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 14, backgroundColor: ds.purple },
  newText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
  list: { padding: 14, gap: 8 },
  note: { fontSize: 14.5, lineHeight: 21, color: ds.text2, paddingVertical: 10, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: ds.line },
  rowOn: { borderColor: ds.purple },
  open: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: 'center', paddingLeft: 14, paddingVertical: 10, gap: 2 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: ds.ink },
  when: { fontSize: 12.5, color: ds.text2 },
  delete: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  deleteText: { fontSize: 13.5, fontWeight: '700', color: ds.text2 },
  deleteSure: { color: '#B42318' },
  pressed: { opacity: 0.7 },
});
