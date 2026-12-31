import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';
import { CopyButton } from '../ai/CopyButton';
import { labelFor } from '../../api/posts';
import { postText, scriptText, type JarvisCard } from '../../api/jarvis';
import { cardTasks, ideaTasks, whenText, type GhostTask } from '../../jarvis/chat';

// Finished work from Jarvis, under his words: ideas, hooks, a post, a script, a saved draft, a post
// waiting for the creator's tap, and the pages a search used. Each has its own buttons.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
const host = (url: string) => {
  const m = url.match(/^https?:\/\/(?:www\.)?([^/?#]+)/i);
  return m ? m[1] : url;
};

type RenderTask = (task: GhostTask) => React.ReactNode;

function Shell({ label, i, children, quiet }: { label?: string; i: number; children: React.ReactNode; quiet?: boolean }) {
  return (
    <Animated.View entering={FadeInDown.delay(60 + i * 60).duration(240)} style={[styles.card, quiet && styles.quiet]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
    </Animated.View>
  );
}

export function JarvisCardView({ card, id, renderTask, onAsk }: { card: JarvisCard; /** Stable per message and position */ id: string; renderTask: RenderTask; onAsk: (q: string) => void }) {
  const buttons = cardTasks(card, id);
  const tasks = buttons.length > 0 ? <View style={styles.tasks}>{buttons.map(renderTask)}</View> : null;
  switch (card.kind) {
    case 'ideas':
      return (
        <>
          {card.ideas.map((idea, i) => (
            <Shell key={`${id}-${i}`} i={i} label={[idea.format, idea.platform ? labelFor(idea.platform) : ''].filter(Boolean).join(' · ')}>
              <Text style={styles.title}>{idea.title}</Text>
              <Text style={styles.quote}>“{idea.hook}”</Text>
              <Text style={styles.why}>{idea.why}</Text>
              <View style={styles.tasks}>
                <Pressable onPress={() => onAsk(`Write the post for "${idea.title}"${idea.platform ? ` for ${labelFor(idea.platform)}` : ''}`)} accessibilityRole="button" style={({ pressed }) => [styles.ask, pointer, pressed && styles.pressed]}>
                  <Text style={styles.askText}>Write this one</Text>
                </Pressable>
                {ideaTasks({ id: `${id}-${i}`, title: idea.title, hook: idea.hook, format: idea.format }).slice(1).map(renderTask)}
              </View>
            </Shell>
          ))}
        </>
      );
    case 'hooks':
      return (
        <Shell i={0} label="Hooks">
          {card.hooks.map((hook, i) => (
            <View key={`${id}-${i}`} style={[styles.hook, i > 0 && styles.divider]}>
              <Text style={styles.hookText}>{hook}</Text>
              <CopyButton text={hook} label={null} what="hook" />
            </View>
          ))}
        </Shell>
      );
    case 'post':
      return (
        <Shell i={0} label={labelFor(card.platform)}>
          <Text style={styles.text} selectable>{card.text}</Text>
          {card.hashtags.length > 0 ? <Text style={styles.tags}>{card.hashtags.join(' ')}</Text> : null}
          <CopyButton text={postText(card)} what="post" />
          {tasks}
        </Shell>
      );
    case 'script':
      return (
        <Shell i={0} label="Video script">
          <Text style={styles.title}>{card.title}</Text>
          <Text style={styles.part}>Hook</Text>
          <Text style={styles.text} selectable>{card.hook}</Text>
          <Text style={styles.part}>Say</Text>
          <Text style={styles.text} selectable>{card.body}</Text>
          {card.cta ? <><Text style={styles.part}>Close</Text><Text style={styles.text} selectable>{card.cta}</Text></> : null}
          {card.onScreenText.length > 0 ? <><Text style={styles.part}>On screen</Text><Text style={styles.text}>{card.onScreenText.join('\n')}</Text></> : null}
          <CopyButton text={scriptText(card)} what="script" />
          {tasks}
        </Shell>
      );
    case 'draft':
      return (
        <Shell i={0} quiet label={card.updated ? 'Draft updated' : 'Saved to drafts'}>
          <Text style={styles.text} numberOfLines={3}>{card.text}</Text>
          {tasks}
        </Shell>
      );
    case 'schedule':
      return (
        <Shell i={0} label={`${labelFor(card.platform)} · ${whenText(card.scheduledAt)}`}>
          <Text style={styles.text} selectable>{card.text}</Text>
          <Text style={styles.why}>Nothing is scheduled until you tap.</Text>
          {tasks}
        </Shell>
      );
    case 'checkin':
      return (
        <Shell i={0} quiet>
          <Text style={styles.done}>{card.alreadyCheckedIn ? 'You were already checked in today' : 'Checked in for today'}</Text>
        </Shell>
      );
    case 'open':
      return tasks;
    case 'sources':
      return (
        <View style={styles.sources}>
          <Text style={styles.why}>Sources</Text>
          {card.sources.map((s) => (
            <Pressable key={s.url} onPress={() => void Linking.openURL(s.url).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${s.title}, ${host(s.url)}`} style={({ pressed }) => [styles.source, pointer, pressed && styles.pressed]}>
              <Text style={styles.sourceText} numberOfLines={1}>{s.title}</Text>
              <Text style={styles.sourceHost} numberOfLines={1}>{host(s.url)}</Text>
            </Pressable>
          ))}
        </View>
      );
  }
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: 'rgba(91, 62, 232, 0.16)', gap: 6 },
  quiet: { backgroundColor: ds.lavenderSoft },
  label: { fontSize: 12.5, fontWeight: '800', color: ds.purple },
  title: { fontSize: 16.5, lineHeight: 22, fontWeight: '800', color: ds.ink, letterSpacing: -0.2 },
  quote: { fontSize: 15, lineHeight: 21, color: ds.ink, fontWeight: '500' },
  why: { fontSize: 13.5, lineHeight: 19, color: ds.text2 },
  text: { fontSize: 15, lineHeight: 22, color: ds.ink },
  tags: { fontSize: 14, lineHeight: 20, color: ds.purple, fontWeight: '600' },
  part: { fontSize: 12.5, fontWeight: '800', color: ds.text2, marginTop: 6 },
  hook: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  divider: { borderTopWidth: 1, borderTopColor: ds.line },
  hookText: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 21, fontWeight: '600', color: ds.ink },
  done: { fontSize: 14.5, fontWeight: '800', color: ds.green },
  tasks: { gap: 8, marginTop: 6 },
  ask: { minHeight: 48, borderRadius: 16, backgroundColor: ds.purple, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  askText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
  pressed: { opacity: 0.75 },
  sources: { gap: 6, paddingHorizontal: 4 },
  source: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: ds.line, backgroundColor: '#FFFFFF' },
  sourceText: { fontSize: 14, fontWeight: '700', color: ds.ink },
  sourceHost: { fontSize: 12.5, color: ds.text2 },
});
