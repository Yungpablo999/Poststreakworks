import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { pastChecks, type AiJob, type JobKind } from '../../api/aiJobs';
import { ds } from '../../theme/colors';
import { SmallButton } from '../creators/SmallButton';
import { GlassCard } from '../glass/GlassCard';
import { Text } from '../ui/AppText';

const SHOWN = 5;
const LOOK_AGAIN_MS = 10_000;

/** "Today, 14:05", "Yesterday, 09:30" or "3 Jan, 18:20" */
export function checkedAt(iso: string, now: Date = new Date(), locale?: string): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  const name = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : at.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  return `${name}, ${time}`;
}

/**
 * Video checks the backend kept, so a creator who left the screen finds the result. Shows nothing when there are none
 * or the backend is older. `title` names a finished one from its result; null when it can't be read.
 */
export function PastChecks({ kind, title, onOpen, refresh }: {
  kind: JobKind;
  title: (result: unknown) => string | null;
  onOpen: (result: unknown) => void;
  /** Change it to look again */
  refresh?: unknown;
}) {
  const [jobs, setJobs] = useState<AiJob[]>([]);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      const found = await pastChecks(kind);
      if (!live) return;
      setJobs(found);
      if (found.some((j) => j.status === 'queued' || j.status === 'running')) timer = setTimeout(() => void look(), LOOK_AGAIN_MS);
    };
    void look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [kind, refresh]);

  const rows = jobs
    .map((job) => ({ job, name: job.status === 'done' ? title(job.result) : job.status === 'failed' ? 'Couldn’t finish' : 'Still checking…' }))
    .filter((r): r is { job: AiJob; name: string } => r.name !== null)
    .slice(0, SHOWN);
  if (!rows.length) return null;

  return (
    <GlassCard radius={20} padding={16}>
      <Text style={styles.heading} accessibilityRole="header">Past checks</Text>
      {rows.map(({ job, name }) => (
        <View key={job.id} style={styles.row}>
          <View style={styles.words}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            <Text style={styles.when}>{job.status === 'failed' && job.error ? job.error : checkedAt(job.createdAt)}</Text>
          </View>
          {job.status === 'done' && <SmallButton title="Open" label={`Open ${name}, ${checkedAt(job.createdAt)}`} onPress={() => onOpen(job.result)} />}
        </View>
      ))}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 15, fontWeight: '800', color: ds.ink, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  words: { flex: 1 },
  name: { fontSize: 14.5, fontWeight: '700', color: ds.ink },
  when: { fontSize: 12.5, color: ds.text2, marginTop: 2 },
});
