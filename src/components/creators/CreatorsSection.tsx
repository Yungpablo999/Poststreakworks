import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  CREATOR_NAME_MAX,
  addCreator,
  creatorsView,
  refreshCreators,
  removeCreator,
  renameCreator,
  useCreators,
  type Creator,
  type CreatorResult,
} from '../../api/creators';
import { useActiveCreator } from '../../creators/activeCreator';
import { switchCreator } from '../../creators/switchCreator';
import { ds } from '../../theme/colors';
import { GlassCard } from '../glass/GlassCard';
import { Text, TextInput } from '../ui/AppText';
import { CreatorLeftoversList } from './CreatorLeftoversList';
import { SmallButton } from './SmallButton';

// "Creators" in the profile (Studio plan): the people an owner manages under one login. Tap one to work as them; add,
// rename or remove them here. After Studio ends they stay listed, with only what is left to stop or remove.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;

function NameField({ value, onChange, onSubmit, label }: { value: string; onChange: (t: string) => void; onSubmit: () => void; label: string }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      placeholder="Their name"
      placeholderTextColor={ds.text3}
      selectionColor={ds.purple}
      autoCapitalize="words"
      autoCorrect={false}
      maxLength={CREATOR_NAME_MAX}
      returnKeyType="done"
      accessibilityLabel={label}
      style={styles.input}
    />
  );
}

/** Someone to work as: a radio row, so a screen reader says which one is on */
function PersonRow({ name, note, on, busy, label, onPress, children }: { name: string; note: string; on: boolean; busy: boolean; label: string; onPress: () => void; children?: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on, busy }} style={({ pressed }) => [styles.person, pointer, pressed && { opacity: 0.7 }]}>
        <View style={[styles.dot, on && styles.dotOn]}>
          {busy ? (
            <ActivityIndicator size="small" color={ds.purple} />
          ) : on ? (
            <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
              <Path d="M20 6L9 17l-5-5" stroke="#FFFFFF" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          ) : null}
        </View>
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.body}>{note}</Text>
        </View>
      </Pressable>
      {children}
    </View>
  );
}

export function CreatorsSection() {
  const s = useCreators();
  const active = useActiveCreator();
  const [adding, setAdding] = useState(false);
  /** The creator whose row is open, and how far */
  const [open, setOpen] = useState<{ id: string; step: 'change' | 'remove' | 'queue' } | null>(null);
  const [text, setText] = useState('');
  /** What is on its way: an action, or the id of who is being moved to ('' is the owner) */
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void refreshCreators();
  }, []);

  const view = creatorsView(s, active !== null);
  if (view === 'hidden') return null;

  const run = async (what: string, work: () => Promise<CreatorResult | void>, done?: () => void) => {
    if (busy !== null) return;
    setBusy(what);
    setMessage(null);
    const result = await work();
    setBusy(null);
    if (result && !result.ok) setMessage(result.message);
    else done?.();
  };
  const moveTo = (creator: Creator | null) => {
    if ((creator?.id ?? null) !== (active?.id ?? null)) void run(creator?.id ?? '', () => switchCreator(creator));
  };
  const show = (next: typeof open, name = '') => {
    setMessage(null);
    setAdding(false);
    setText(name);
    setOpen(next);
  };
  const add = () => {
    if (text.trim()) void run('add', () => addCreator(text), () => { setAdding(false); setText(''); });
  };
  const rename = (c: Creator) => {
    if (text.trim() === c.name) return setOpen(null);
    if (text.trim()) void run('rename', () => renameCreator(c.id, text), () => setOpen(null));
  };

  const used = s.creators.length + 1;
  const full = s.limit > 0 && used >= s.limit;
  const confirmRemove = (c: Creator) => (
    <View style={styles.panel}>
      <Text style={styles.name}>{`Remove ${c.name}?`}</Text>
      <Text style={styles.body}>
        {`This permanently deletes ${c.name}’s posts and anything scheduled, their drafts, connected accounts, media, chats, streak and what Jarvis learned about them. It cannot be undone. Posts that are already out stay on each platform.`}
      </Text>
      <View style={styles.buttons}>
        <SmallButton title="Keep" onPress={() => show(null)} disabled={busy !== null} />
        <SmallButton title={busy === 'remove' ? 'Removing…' : 'Remove'} label={`Yes, remove ${c.name}`} danger onPress={() => void run('remove', () => removeCreator(c), () => setOpen(null))} disabled={busy !== null} />
      </View>
    </View>
  );

  return (
    <View>
      <Text style={styles.title} accessibilityRole="header">Creators</Text>
      <GlassCard strong radius={22} padding={0}>
        {view === 'loading' ? (
          <View style={[styles.line, styles.center]} accessible accessibilityLabel="Loading your creators">
            <ActivityIndicator color={ds.purple} />
            <Text style={styles.body}>Loading your creators…</Text>
          </View>
        ) : view === 'error' ? null : (
          <View style={styles.line}>
            <Text style={styles.body}>
              {view === 'ended'
                ? 'Your Studio plan has ended, so scheduled posts for these creators won’t go out. Nothing was deleted. You can cancel what is planned, disconnect their accounts or remove them.'
                : `Tap a name to work as them. Each has their own posts, accounts, ideas and streak.${s.limit > 0 ? ` ${used} of ${s.limit}, you included.` : ''}`}
            </Text>
          </View>
        )}

        {view === 'ready' ? (
          <View accessibilityRole="radiogroup">
            <PersonRow name="You" note={active ? 'Your own profile' : 'Working as yourself'} on={!active} busy={busy === ''} label="Work as yourself" onPress={() => moveTo(null)} />
            {s.creators.map((c) => (
              <View key={c.id} style={styles.divided}>
                <PersonRow name={c.name} note={active?.id === c.id ? 'Working as them' : 'Tap to work as them'} on={active?.id === c.id} busy={busy === c.id} label={`Work as ${c.name}`} onPress={() => moveTo(c)}>
                  <SmallButton title={open?.id === c.id ? 'Close' : 'Change'} label={open?.id === c.id ? `Close ${c.name}` : `Change ${c.name}`} plain onPress={() => show(open?.id === c.id ? null : { id: c.id, step: 'change' }, c.name)} disabled={busy !== null} />
                </PersonRow>
                {open?.id === c.id && open.step === 'change' ? (
                  <View style={styles.panel}>
                    <NameField value={text} onChange={setText} onSubmit={() => rename(c)} label={`New name for ${c.name}`} />
                    <View style={styles.buttons}>
                      <SmallButton title="Remove" label={`Remove ${c.name}`} danger onPress={() => show({ id: c.id, step: 'remove' })} disabled={busy !== null} />
                      <SmallButton title={busy === 'rename' ? 'Saving…' : 'Save name'} label="Save name" main onPress={() => rename(c)} disabled={busy !== null || !text.trim()} />
                    </View>
                  </View>
                ) : null}
                {open?.id === c.id && open.step === 'remove' ? confirmRemove(c) : null}
              </View>
            ))}
            {s.creators.length === 0 && !adding ? (
              <View style={[styles.divided, styles.line]}>
                <Text style={styles.body}>No creators yet. Add one and you can move between them here.</Text>
              </View>
            ) : null}
            <View style={[styles.divided, styles.line]}>
              {full ? (
                <Text style={styles.body}>That’s everyone your plan covers. Remove one to add another.</Text>
              ) : adding ? (
                <>
                  <NameField value={text} onChange={setText} onSubmit={add} label="Name of the new creator" />
                  <View style={styles.buttons}>
                    <SmallButton title="Cancel" onPress={() => { setAdding(false); setText(''); setMessage(null); }} disabled={busy !== null} />
                    <SmallButton title={busy === 'add' ? 'Adding…' : 'Add'} label="Add" main onPress={add} disabled={busy !== null || !text.trim()} />
                  </View>
                </>
              ) : (
                <SmallButton title="Add a creator" main onPress={() => { show(null); setAdding(true); }} disabled={busy !== null} />
              )}
            </View>
          </View>
        ) : null}

        {view === 'ended'
          ? s.creators.map((c) => {
              const step = open?.id === c.id ? open.step : null;
              return (
                <View key={c.id} style={[styles.divided, styles.line]}>
                  <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
                  <View style={styles.buttons}>
                    <SmallButton title={step === 'queue' ? 'Close' : 'What’s planned'} label={step === 'queue' ? `Close ${c.name}` : `See what is planned for ${c.name}`} onPress={() => show(step === 'queue' ? null : { id: c.id, step: 'queue' })} disabled={busy !== null} />
                    <SmallButton title="Remove" label={`Remove ${c.name}`} danger onPress={() => show({ id: c.id, step: 'remove' })} disabled={busy !== null} />
                  </View>
                  {step === 'queue' ? <CreatorLeftoversList creator={c} /> : null}
                  {step === 'remove' ? confirmRemove(c) : null}
                </View>
              );
            })
          : null}

        {message ?? s.error ? (
          <View style={[styles.line, view !== 'error' && styles.divided]}>
            <Text style={styles.error} accessibilityLiveRegion="polite">{message ?? s.error}</Text>
            {!message ? (
              <View style={styles.buttons}>
                <SmallButton title="Try again" onPress={() => void refreshCreators()} disabled={s.loading} />
              </View>
            ) : null}
          </View>
        ) : null}
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { fontSize: 15, fontWeight: '800', color: ds.ink, marginTop: 20, marginBottom: 8 },
  line: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  center: { flexDirection: 'row', alignItems: 'center' },
  divided: { borderTopWidth: 1, borderTopColor: 'rgba(23, 20, 32, 0.06)' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  person: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 8 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: ds.line, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: ds.purple, borderColor: ds.purple },
  name: { fontSize: 15, fontWeight: '800', color: ds.ink },
  body: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: ds.text2 },
  panel: { paddingHorizontal: 14, paddingBottom: 14, gap: 8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 48, paddingHorizontal: 14, borderRadius: 16, backgroundColor: ds.surface, borderWidth: 1.5, borderColor: ds.line, fontSize: 15.5, fontWeight: '600', color: ds.ink },
  error: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#B91C1C' },
});
