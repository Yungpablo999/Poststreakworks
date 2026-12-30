import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { describeCreatorsError, leftoversApi, refreshCreators, type Creator, type CreatorLeftovers } from '../../api/creators';
import { ApiError } from '../../api/authFetch';
import { labelFor } from '../../api/posts';
import { nextPostLabel } from '../../api/queueMapping';
import { ds } from '../../theme/colors';
import { Text } from '../ui/AppText';
import { SmallButton } from './SmallButton';

/** After Studio ended: what is still planned and connected for a creator. It can be stopped here, nothing else. */
export function CreatorLeftoversList({ creator }: { creator: Creator }) {
  const [left, setLeft] = useState<CreatorLeftovers | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Tapped once: the second tap does it */
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      // Studio is back, or the creator is gone: the list above knows which
      if (e instanceof ApiError && [403, 404].includes(e.status)) void refreshCreators();
      if (alive.current) setError(describeCreatorsError(e));
    } finally {
      if (alive.current) {
        setBusy(false);
        setSure(null);
      }
    }
  }, []);
  const load = useCallback(() => run(async () => {
    const found = await leftoversApi.load(creator.id);
    if (alive.current) setLeft(found);
  }), [run, creator.id]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const stop = (key: string, work: () => Promise<void>, without: (l: CreatorLeftovers) => CreatorLeftovers) => {
    if (busy) return;
    if (sure !== key) return setSure(key);
    void run(async () => {
      await work();
      if (alive.current) setLeft((l) => l && without(l));
    });
  };

  return (
    <View style={styles.wrap}>
      {!left && busy ? <ActivityIndicator color={ds.purple} accessibilityLabel={`Loading what is planned for ${creator.name}`} /> : null}
      {left ? (
        <>
          <Text style={styles.head}>Scheduled posts</Text>
          {left.posts.length === 0 ? <Text style={styles.body}>Nothing scheduled.</Text> : null}
          {left.posts.map((p) => (
            <View key={p.id} style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.body}>{[labelFor(p.platform), p.at ? nextPostLabel(p.at) : 'No date'].join(' · ')}</Text>
              </View>
              <SmallButton
                title={sure === p.id ? 'Yes, cancel' : 'Cancel'}
                label={sure === p.id ? `Yes, cancel this post: ${p.title}` : `Cancel this post: ${p.title}`}
                danger={sure === p.id}
                disabled={busy}
                onPress={() => stop(p.id, () => leftoversApi.cancelPost(creator.id, p.id), (l) => ({ ...l, posts: l.posts.filter((x) => x.id !== p.id) }))}
              />
            </View>
          ))}
          <Text style={styles.head}>Connected accounts</Text>
          {left.platforms.length === 0 ? <Text style={styles.body}>None connected.</Text> : null}
          {left.platforms.map((id) => (
            <View key={id} style={styles.row}>
              <Text style={[styles.title, styles.flex]}>{labelFor(id)}</Text>
              <SmallButton
                title={sure === id ? 'Yes, disconnect' : 'Disconnect'}
                label={sure === id ? `Yes, disconnect ${labelFor(id)}` : `Disconnect ${labelFor(id)}`}
                danger={sure === id}
                disabled={busy}
                onPress={() => stop(id, () => leftoversApi.disconnect(creator.id, id), (l) => ({ ...l, platforms: l.platforms.filter((x) => x !== id) }))}
              />
            </View>
          ))}
        </>
      ) : null}
      {error ? (
        <>
          <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>
          {!left ? <SmallButton title="Try again" onPress={() => void load()} disabled={busy} /> : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: 8, alignItems: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  head: { fontSize: 13, fontWeight: '800', color: ds.text2, marginTop: 6 },
  title: { fontSize: 14, fontWeight: '700', color: ds.ink },
  body: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: ds.text2 },
  error: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#B91C1C' },
});
