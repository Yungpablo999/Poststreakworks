import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import {
  AllowanceRow, Toggle, Chip, IconBubble, LabHero, LabIcon, LabPage, PackCard, SectionTitle, Tabs, VideoFrame,
  WorkingCard, enter, labStyles, pointer, tick, useCheckout, useFakeJob, yay, type LabScreenProps,
} from '../components/videolab/LabKit';
import { DUB_LANGUAGES, usage } from '../config/videoLab';
import { react } from '../mascot/mascot';
import { ds, goldTokens } from '../theme/colors';

// Dub & Avatar: your video in other languages (with lip-sync), and an AI
// avatar of you for days you can't film. Add-on packs on paid plans only (Free sees the locked preview);
// Autopilot includes 5 dubbing minutes, Studio 20 dubbing + 5 avatar.

const HELLO: Record<string, string> = {
  es: 'Grabo una semana de posts en 2 horas',
  fr: 'Je filme une semaine de posts en 2 heures',
  de: 'Ich filme eine Woche Posts in 2 Stunden',
  pt: 'Gravo uma semana de posts em 2 horas',
  it: 'Giro una settimana di post in 2 ore',
  hi: 'Main 2 ghante mein ek hafte ke posts banata hoon',
};

export function VideoPacksScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const { buyPack, modals } = useCheckout(props.onSwitchToPro);
  const [tab, setTab] = useState<'dub' | 'avatar'>('dub');
  const [langs, setLangs] = useState<string[]>(isPro && !isNew ? ['es', 'fr'] : ['es']);
  const [lipSync, setLipSync] = useState(true);
  const [showing, setShowing] = useState('es');
  const dubJob = useFakeJob(3, 700);
  const avatarJob = useFakeJob(3, 700);
  const dubMinutes = typeof u.plan.dubMin === 'number' ? u.plan.dubMin : 0;
  const hasDubMinutes = dubMinutes - u.dubUsed > 0;
  const twinReady = isPro && !isNew;

  useEffect(() => {
  }, [dubJob.done]);

  const dub = () => {
    if (!hasDubMinutes) return buyPack('dubbing');
    yay();
    dubJob.start();
  };

  return (
    <LabPage props={props} footer={modals}>
      <LabHero
        kicker="Dub & Avatar"
        title={tab === 'dub' ? 'Your videos, in other languages' : 'An AI avatar of you'}
        body={
          tab === 'dub'
            ? 'Post the same video in Spanish, French and more. It still sounds like you, with optional lip-sync.'
            : 'Write a script and your avatar says it on camera, in your voice.'
        }
        emotion={tab === 'dub' ? 'excited' : 'cool'}
      >
        <View style={{ marginTop: 16 }}>
          <Tabs<'dub' | 'avatar'>
            value={tab}
            onChange={setTab}
            options={[
              { id: 'dub', label: 'Dubbing' },
              { id: 'avatar', label: 'AI Avatar' },
            ]}
          />
        </View>
      </LabHero>

      {tab === 'dub' ? (
        <Animated.View key="dub" entering={FadeIn.duration(240)}>
          {/* Languages */}
          <SectionTitle title="Pick languages" right={<Text style={labStyles.small}>{langs.length} picked</Text>} />
          <View style={labStyles.grid}>
            {DUB_LANGUAGES.map((l) => {
              const on = langs.includes(l.id);
              return (
                <Pressable
                  key={l.id}
                  onPress={() => {
                    tick();
                    setLangs((cur) => (on ? cur.filter((x) => x !== l.id) : [...cur, l.id]));
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[styles.lang, on && styles.langOn, pointer]}
                >
                  <View style={labStyles.row}>
                    <Text style={[labStyles.bodyStrong, styles.flex]}>{l.name}</Text>
                    {on && <LabIcon name="check" size={14} color={ds.ink} />}
                  </View>
                  <Text style={labStyles.small}>{l.reach}</Text>
                </Pressable>
              );
            })}
          </View>

          <GlassCard strong radius={22} padding={6} style={{ marginTop: 12 }}>
            <View style={styles.toggleRow}>
              <IconBubble name="avatar" size={36} />
              <View style={styles.flex}>
                <Text style={labStyles.bodyStrong}>Lip-sync</Text>
                <Text style={labStyles.small}>Your mouth moves with the new words</Text>
              </View>
              <Toggle value={lipSync} onChange={setLipSync} label="Lip-sync" />
            </View>
          </GlassCard>

          {/* Result / run */}
          <View style={{ marginTop: 16 }}>
            {dubJob.running ? (
              <WorkingCard title="Dubbing your video" steps={['Writing the translation', 'Speaking it in your voice', lipSync ? 'Matching your lips' : 'Mixing the sound']} step={dubJob.step} />
            ) : dubJob.done || (isPro && !isNew) ? (
              <Animated.View entering={FadeIn.duration(260)}>
                <GlassCard strong radius={24} padding={14}>
                  <View style={[labStyles.row, { flexWrap: 'wrap', marginBottom: 10 }]}>
                    {langs.map((id) => (
                      <Pressable key={id} onPress={() => { tick(); setShowing(id); }} style={[styles.langPill, showing === id && styles.langPillOn, pointer]} accessibilityRole="button">
                        <Text style={[styles.langPillText, showing === id && { color: '#FFFFFF' }]}>{DUB_LANGUAGES.find((l) => l.id === id)?.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <VideoFrame frame={1} seconds={38} height={300} caption={HELLO[langs.includes(showing) ? showing : langs[0] ?? 'es']} captionStyle="clean" style={styles.preview} />
                  <View style={{ marginTop: 12, gap: 10 }}>
                    <AppButton title="Post the dubbed versions" onPress={() => onOpen?.('composer')} />
                  </View>
                </GlassCard>
              </Animated.View>
            ) : null}
          </View>

          {/* Allowance */}
          <SectionTitle title="Your dubbing minutes" />
          <GlassCard strong radius={22} padding={16}>
            {hasDubMinutes ? (
              <AllowanceRow label="Dubbing" used={u.dubUsed} limit={dubMinutes} />
            ) : (
              <View style={labStyles.row}>
                <IconBubble name="globe" size={36} />
                <Text style={[labStyles.body, styles.flex]}>
                  No dubbing minutes left this month. Add more below.
                </Text>
              </View>
            )}
            {hasDubMinutes && !dubJob.running && !dubJob.done && (
              <View style={{ marginTop: 12 }}>
                <AppButton
                  title={hasDubMinutes ? `Dub into ${langs.length} language${langs.length === 1 ? '' : 's'}` : 'Get a dubbing pack'}
                  variant={hasDubMinutes ? 'primary' : 'gold'}
                  disabled={langs.length === 0}
                  onPress={dub}
                />
              </View>
            )}
          </GlassCard>
          <View style={{ marginTop: 12 }}>
            <PackCard id="dubbing" onBuy={buyPack} />
          </View>
        </Animated.View>
      ) : (
        <Animated.View key="avatar" entering={FadeIn.duration(240)}>
          <SectionTitle title={twinReady ? 'Your avatar' : 'Set up your avatar'} right={twinReady ? <Chip label="Ready" tone="green" /> : undefined} />
          {twinReady ? (
            <GlassCard strong radius={24} padding={14}>
              <VideoFrame frame={0} seconds={avatarJob.done ? 34 : undefined} height={300} caption={avatarJob.done ? 'Three things I wish I knew' : undefined} captionStyle="pop" style={styles.preview} />
              <View style={styles.script}>
                <Text style={styles.scriptLabel}>Script</Text>
                <Text style={labStyles.body}>“Three things I wish I knew before I started posting. One: you don’t need to post every day…”</Text>
              </View>
              {avatarJob.running ? (
                <WorkingCard title="Making your avatar video" steps={['Reading your script', 'Speaking in your voice', 'Rendering the video']} step={avatarJob.step} />
              ) : avatarJob.done ? (
                <AppButton title="Continue to post" onPress={() => onOpen?.('composer')} />
              ) : (
                <AppButton title="Get an avatar pack to film" variant="gold" onPress={() => buyPack('avatar')} />
              )}
              {!avatarJob.running && !avatarJob.done && (
                <Pressable onPress={() => { tick(); avatarJob.start(); }} style={[styles.demoLink, pointer]} accessibilityRole="button">
                  <Text style={styles.demoLinkText}>Watch a sample first</Text>
                </Pressable>
              )}
            </GlassCard>
          ) : (
            <GlassCard strong radius={24} padding={16}>
              {[
                { t: 'Film 2 minutes of you talking', b: 'Good light, look at the camera, be yourself' },
                { t: 'Say the consent line on camera', b: 'Only you can make an avatar of you' },
                { t: 'We build your avatar', b: 'About 20 minutes. We’ll let you know' },
              ].map((s, i) => (
                <View key={s.t} style={[labStyles.row, { marginBottom: 12 }]}>
                  <View style={styles.num}>
                    <Text style={styles.numText}>{i + 1}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={labStyles.bodyStrong}>{s.t}</Text>
                    <Text style={labStyles.small}>{s.b}</Text>
                  </View>
                </View>
              ))}
              <AppButton title="Get an avatar pack to start" variant="gold" onPress={() => buyPack('avatar')} />
              <Text style={[labStyles.small, { textAlign: 'center', marginTop: 8 }]}>Uses avatar minutes, added below.</Text>
            </GlassCard>
          )}
          <View style={{ marginTop: 12 }}>
            <PackCard id="avatar" onBuy={buyPack} />
          </View>
        </Animated.View>
      )}

    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lang: { flexBasis: '46%', flexGrow: 1, gap: 4, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  langOn: { borderColor: ds.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  langPill: { paddingHorizontal: 12, height: 30, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.12)' },
  langPillOn: { backgroundColor: ds.ink, borderColor: ds.ink },
  langPillText: { fontSize: 12.5, fontWeight: '600', color: ds.text2 },
  preview: { alignSelf: 'center', width: '100%', maxWidth: 280 },
  script: { marginVertical: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23, 20, 32, 0.10)' },
  scriptLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: ds.text3, marginBottom: 4, textTransform: 'uppercase' },
  demoLink: { alignSelf: 'center', paddingVertical: 10 },
  demoLinkText: { fontSize: 14, fontWeight: '600', color: ds.purple },
  num: { width: 22 },
  numText: { fontSize: 13, fontWeight: '600', color: ds.text3, fontVariant: ['tabular-nums'] },
});
