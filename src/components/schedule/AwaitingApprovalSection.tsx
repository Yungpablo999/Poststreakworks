import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassCard } from '../glass/GlassCard';
import {
  approveAwaitingPost,
  discardAwaitingPost,
  getQueueState,
  nextPostLabel,
  refreshQueue,
  subscribeToQueue,
  type AwaitingPost,
} from '../../api/queue';
import { ds } from '../../theme/colors';

// "Waiting for your OK": posts Autopilot wrote in "Schedule after I approve" mode. They are not scheduled and
// never go out until the creator approves each one. Approve schedules it; Discard (after a
// confirm) deletes it. Both update at once and put the card back with a message if the server says no.
// Renders nothing when there is nothing waiting.

const PLATFORM_LABEL: Record<AwaitingPost['platform'], string> = {
  linkedin: 'LinkedIn',
  threads: 'Threads',
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
};

interface Props {
  /** Shows a message (the screen's toast). Without it, the message shows under the heading. */
  onToast?: (message: string) => void;
}

export function AwaitingApprovalSection({ onToast }: Props) {
  const queue = useSyncExternalStore(subscribeToQueue, getQueueState, getQueueState);
  const awaiting = queue.awaiting ?? [];
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!getQueueState().loaded) void refreshQueue();
  }, []);

  const say = (m: string) => {
    if (onToast) onToast(m);
    else setNotice(m);
  };

  const approve = async (id: string) => {
    setBusy(id);
    setConfirming(null);
    const res = await approveAwaitingPost(id);
    setBusy(null);
    say(res.ok ? 'Approved. It is in your schedule now.' : res.error);
  };

  const discard = async (id: string) => {
    setBusy(id);
    setConfirming(null);
    const res = await discardAwaitingPost(id);
    setBusy(null);
    say(res.ok ? 'Discarded. It will not be posted.' : res.error);
  };

  if (awaiting.length === 0) {
    return notice ? <Text style={styles.notice}>{notice}</Text> : null;
  }

  return (
    <View style={styles.wrap} accessibilityLabel="Waiting for your OK">
      <Text style={styles.heading}>Waiting for your OK</Text>
      <Text style={styles.sub}>
        Jarvis wrote {awaiting.length === 1 ? 'this post' : `these ${awaiting.length} posts`}. Nothing is scheduled or posted until you approve it.
      </Text>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      <View style={styles.stack}>
        {awaiting.map((p) => (
          <GlassCard key={p.id} strong radius={20} padding={14}>
            <Text style={styles.eyebrow}>{PLATFORM_LABEL[p.platform].toUpperCase()} · NOT SCHEDULED YET</Text>
            <Text style={styles.body}>{p.content || 'This post has no text.'}</Text>
            <Text style={styles.meta}>
              {`Goes to ${PLATFORM_LABEL[p.platform]} only after you approve it`}
              {p.at != null && p.at > Date.now() ? ` · planned for ${nextPostLabel(p.at)}` : ''}
            </Text>
            {confirming === p.id ? (
              <View style={styles.actions}>
                <Text style={styles.confirm}>Discard this post? It won’t be posted.</Text>
                <View style={styles.row}>
                  <AppButton title="Keep it" variant="outline" onPress={() => setConfirming(null)} style={styles.btn} />
                  <AppButton title="Yes, discard" variant="quiet" onPress={() => void discard(p.id)} style={styles.btn} accessibilityLabel="Yes, discard this post" />
                </View>
              </View>
            ) : (
              <View style={[styles.row, styles.actions]}>
                <AppButton title={busy === p.id ? 'Working…' : 'Approve'} onPress={() => void approve(p.id)} disabled={busy !== null} style={styles.btn} accessibilityLabel="Approve this post" />
                <AppButton title="Discard" variant="outline" onPress={() => setConfirming(p.id)} disabled={busy !== null} style={styles.btn} accessibilityLabel="Discard this post" />
              </View>
            )}
          </GlassCard>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16, marginBottom: 8 },
  heading: { fontSize: 17, fontWeight: '800', color: ds.ink, letterSpacing: -0.2 },
  sub: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: ds.text2, marginTop: 4 },
  notice: { fontSize: 12.5, lineHeight: 18, fontWeight: '700', color: ds.purple, marginTop: 8 },
  stack: { gap: 10, marginTop: 12 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: ds.purple },
  body: { fontSize: 14.5, lineHeight: 21, fontWeight: '600', color: ds.ink, marginTop: 6 },
  meta: { fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: ds.text3, marginTop: 8 },
  actions: { marginTop: 12 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1 },
  confirm: { fontSize: 13.5, fontWeight: '700', color: ds.ink, marginBottom: 10 },
});
