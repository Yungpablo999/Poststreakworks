import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from '../SafeArea';
import Animated, { Easing, FadeIn, FadeInUp, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassBackdrop } from '../glass/GlassBackdrop';
import { GlassCard } from '../glass/GlassCard';
import { GlassSheet } from '../glass/GlassSheet';
import { FreeAppHeader } from '../FreeAppHeader';
import { FloatingTabBar, type TabType } from '../FloatingTabBar';
import { UserProfileModal, type UserProfileData } from '../UserProfileModal';
import { AnimatedCompletionModal } from '../AnimatedCompletionModal';
import { usePageWidth } from '../../hooks/useBreakpoint';
import { DESIGN_MODE } from '../../config/designMode';
import { PACKS, PLANS, type Pack, type PackId, type Persona, type PlanInfo } from '../../config/videoLab';
import type { Emotion } from '../../mascot/mascot';
import { ds, goldTokens } from '../../theme/colors';

// Shared pieces for Video Lab (clips, editing, sound, dubbing, avatars) and
// Viral Coach. Glass cards, the mascot, gold only for Pro, hand-drawn icons.

export const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
export const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};
export const yay = () => {
  if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
};
export const enter = (i: number) => FadeInUp.delay(i * 70).duration(480).easing(Easing.out(Easing.cubic));

export type LabScreen = 'video-lab' | 'clip-maker' | 'video-editor' | 'studio-sound' | 'video-packs' | 'viral-coach' | 'composer' | 'jarvis-pro';

export interface LabScreenProps {
  tier: 'free' | 'pro';
  persona: Persona;
  onBack?: () => void;
  onOpen?: (screen: LabScreen) => void;
  onNavigateTab?: (tab: TabType) => void;
  onLogout?: () => void;
  userProfile?: UserProfileData;
  onSaveProfile?: (updated: UserProfileData) => void;
  onTogglePersona?: () => void;
  onSwitchToPro?: () => void;
  onSwitchToFree?: () => void;
  /** Free plan: open Video Lab with this tool's peek already showing */
  initialPreview?: 'clip-maker' | 'video-editor' | 'studio-sound' | 'video-packs';
}

// ─── Hand-drawn icons ───────────────────────────────────────────────────────
const line = (c: string, w = 2.1) => ({ stroke: c, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' });

export type LabIconName =
  | 'clip' | 'edit' | 'sound' | 'globe' | 'avatar' | 'coach' | 'upload' | 'play' | 'check' | 'lock'
  | 'spark' | 'receipt' | 'versus' | 'music' | 'captions' | 'film' | 'flame' | 'arrow';

export function LabIcon({ name, size = 20, color = ds.purple }: { name: LabIconName; size?: number; color?: string }) {
  const s = line(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'clip' && (
        <>
          <Circle cx="6" cy="6" r="3" {...s} />
          <Circle cx="6" cy="18" r="3" {...s} />
          <Path d="M8.2 7.8L20 19M8.2 16.2L20 5" {...s} />
        </>
      )}
      {name === 'edit' && (
        <>
          <Path d="M4 20L15 9" {...s} />
          <Path d="M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2zM19 11l.7 1.3L21 13l-1.3.7L19 15l-.7-1.3L17 13l1.3-.7L19 11z" {...s} />
        </>
      )}
      {name === 'sound' && <Path d="M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0" {...s} />}
      {name === 'globe' && (
        <>
          <Circle cx="12" cy="12" r="9" {...s} />
          <Path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" {...s} />
        </>
      )}
      {name === 'avatar' && (
        <>
          <Circle cx="10" cy="8" r="4" {...s} />
          <Path d="M3 21a7 7 0 0114 0" {...s} />
          <Path d="M19 3l.8 1.7L21.5 5.5l-1.7.8L19 8l-.8-1.7-1.7-.8 1.7-.8L19 3z" {...s} />
        </>
      )}
      {name === 'coach' && (
        <>
          <Circle cx="12" cy="12" r="9" {...s} />
          <Circle cx="12" cy="12" r="5" {...s} />
          <Circle cx="12" cy="12" r="1.2" {...s} />
        </>
      )}
      {name === 'upload' && <Path d="M12 16V4M7 9l5-5 5 5M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" {...s} />}
      {name === 'play' && <Path d="M8 5.5v13l10.5-6.5L8 5.5z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />}
      {name === 'check' && <Path d="M20 6L9 17l-5-5" {...line(color, 2.8)} />}
      {name === 'lock' && (
        <>
          <Rect x="5" y="11" width="14" height="10" rx="2.5" {...s} />
          <Path d="M8 11V8a4 4 0 118 0v3" {...s} />
        </>
      )}
      {name === 'spark' && <Path d="M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5L4.5 10.5 10 8.5 12 3z" {...s} />}
      {name === 'receipt' && (
        <>
          <Path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3z" {...s} />
          <Path d="M9 8h6M9 12h6M9 16h3" {...s} />
        </>
      )}
      {name === 'versus' && <Path d="M4 5l4 10 4-10M20 6.5c-.8-1-1.9-1.5-3.2-1.5-1.7 0-2.8 1-2.8 2.4 0 3.4 6.4 2 6.4 5.6 0 1.5-1.3 2.5-3.2 2.5-1.4 0-2.6-.6-3.4-1.6M8 19h8" {...s} />}
      {name === 'music' && (
        <>
          <Path d="M9 18V5l11-2v13" {...s} />
          <Circle cx="6" cy="18" r="3" {...s} />
          <Circle cx="17" cy="16" r="3" {...s} />
        </>
      )}
      {name === 'captions' && (
        <>
          <Rect x="3" y="5" width="18" height="14" rx="3" {...s} />
          <Path d="M7 11h4M13 11h4M7 15h7" {...s} />
        </>
      )}
      {name === 'film' && (
        <>
          <Rect x="3" y="4" width="18" height="16" rx="3" {...s} />
          <Path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5" {...s} />
        </>
      )}
      {name === 'flame' && <Path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2.2 1.2-3.6 2.4-4.6.3 1.6 1 2.6 2 3 0-3.2.2-5.8.6-8.4z" {...s} />}
      {name === 'arrow' && <Path d="M5 12h14M13 6l6 6-6 6" {...s} />}
    </Svg>
  );
}

// ─── Page shell ─────────────────────────────────────────────────────────────
export function LabPage({
  props,
  activeTab = 'create',
  children,
  footer,
}: {
  props: LabScreenProps;
  activeTab?: TabType;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const pageWidth = usePageWidth();
  const [showProfile, setShowProfile] = useState(false);
  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader
          backgroundColor="transparent"
          onBack={props.onBack}
          onOpenProfile={() => setShowProfile(true)}
          userProfile={props.userProfile}
          userPersona={props.persona}
          onTogglePersona={props.onTogglePersona}
          onSwitchToPro={props.onSwitchToPro}
          onSwitchToFree={props.onSwitchToFree}
        />
        <ScrollView contentContainerStyle={[styles.scroll, pageWidth]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </SafeAreaView>
      {footer}
      <FloatingTabBar activeTab={activeTab} onTabPress={(t) => props.onNavigateTab?.(t)} />
      <UserProfileModal
        visible={showProfile}
        onClose={() => setShowProfile(false)}
        onLogout={props.onLogout}
        initialProfile={props.userProfile}
        onSaveProfile={props.onSaveProfile}
      />
    </View>
  );
}

// ─── Small pieces ───────────────────────────────────────────────────────────
export function ProChip({ label = 'PRO' }: { label?: string }) {
  return <Text style={styles.proText}>{label}</Text>;
}

/** Quiet tag: small caps text, colour only for meaning */
export function Chip({ label, tone = 'lavender' }: { label: string; tone?: 'lavender' | 'green' | 'grey' | 'gold' }) {
  const color = tone === 'green' ? ds.green : tone === 'gold' ? goldTokens.dark : tone === 'grey' ? ds.text3 : ds.purple;
  return (
    <View style={[styles.chip, { borderColor: tone === 'gold' ? goldTokens.border : 'rgba(23, 20, 32, 0.12)' }]}>
      <Text style={[styles.chipText, { color }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section}>{title}</Text>
      {right}
    </View>
  );
}

export function IconBubble({ name, gold, size = 42 }: { name: LabIconName; gold?: boolean; size?: number }) {
  return (
    <View style={[styles.iconBubble, { width: size, height: size, borderRadius: size * 0.3 }, gold && styles.iconBubbleGold]}>
      <LabIcon name={name} size={size * 0.46} color={gold ? goldTokens.dark : ds.ink} />
    </View>
  );
}

/** Page header: small caps label, a large headline and one line. No card, no mascot. */
export function LabHero({
  kicker,
  title,
  body,
  pro,
  tag,
  children,
}: {
  kicker?: string;
  title: string;
  body: string;
  /** Kept for older calls; the header has no mascot */
  emotion?: Emotion;
  pro?: boolean;
  /** Gold small caps beside the kicker, e.g. "Creator & up" (overrides "Pro") */
  tag?: string;
  children?: React.ReactNode;
}) {
  return (
    <Animated.View entering={enter(0)} style={styles.hero}>
      {kicker ? (
        <View style={styles.heroTop}>
          <Text style={styles.kicker}>{kicker}</Text>
          {(pro || tag) && <ProChip label={tag ?? 'Pro'} />}
        </View>
      ) : null}
      <Text style={styles.heroTitle}>{title}</Text>
      <Text style={styles.heroBody}>{body}</Text>
      {children}
    </Animated.View>
  );
}

/** A thin bar */
export function Meter({ used, limit }: { used: number; limit: number; gold?: boolean }) {
  const pct = limit > 0 ? Math.min(1, used / limit) : 0;
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(pct, { duration: 800, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  }, [pct, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.meterTrack}>
      <Animated.View style={[styles.meterFill, fill]} />
    </View>
  );
}

/** Minutes left this month for one allowance, or an upgrade line on Free */
export function AllowanceRow({ label, used, limit, unit = 'min' }: { label: string; used: number; limit: number; unit?: string }) {
  const left = Math.max(0, limit - used);
  return (
    <View style={styles.allowRow}>
      <View style={styles.allowHead}>
        <Text style={styles.allowLabel}>{label}</Text>
        <Text style={styles.allowNum}>
          {left} <Text style={styles.allowOf}>of {limit} {unit} left</Text>
        </Text>
      </View>
      {/* The bar shows what's left, so it matches the number */}
      <Meter used={left} limit={limit} gold />
    </View>
  );
}

/** Pretend checkout in design mode; "opens soon" everywhere else */
export function useCheckout(onSwitchToPro?: () => void) {
  const [pack, setPack] = useState<Pack | null>(null);
  const [pro, setPro] = useState(false);
  const [soon, setSoon] = useState<'pack' | 'plan' | null>(null);
  const buyPack = (id: PackId) => {
    yay();
    if (DESIGN_MODE) setPack(PACKS[id]);
    else setSoon('pack');
  };
  const upgrade = () => {
    yay();
    if (DESIGN_MODE) setPro(true);
    else setSoon('plan');
  };
  const modals = (
    <>
      <AnimatedCompletionModal
        xpEarned={0}
        streakCount={0}
        visible={!!pack}
        title={pack ? `${pack.name} pack added` : ''}
        subtitle="Pretend checkout (design mode). Nobody was charged."
        badgeText="PACK ADDED"
        actionText="Nice"
        onDismiss={() => {
          setPack(null);
        }}
      />
      <AnimatedCompletionModal
        xpEarned={0}
        streakCount={0}
        visible={pro}
        title="You’re on Autopilot"
        subtitle="Pretend checkout (design mode). Clips, editing and the full Viral Coach are unlocked."
        badgeText="PRO UNLOCKED"
        actionText="Let’s go"
        onDismiss={() => {
          setPro(false);
          onSwitchToPro?.();
        }}
      />
      <AnimatedCompletionModal
        xpEarned={0}
        streakCount={0}
        visible={!!soon}
        title={soon === 'pack' ? 'Packs open soon' : 'Paid plans open soon'}
        subtitle={
          soon === 'pack'
            ? 'Add-on packs aren’t on sale yet. We’ll tell you the moment they open.'
            : 'Paid plans aren’t on sale yet. We’ll tell you the moment they open.'
        }
        badgeText="COMING SOON"
        actionText="Got it"
        onDismiss={() => setSoon(null)}
      />
    </>
  );
  return { buyPack, upgrade, modals };
}

/** Free plan: one calm card and one gold button */
export function UpgradeCard({ title, body, onUpgrade, style }: { title: string; body: string; onUpgrade: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <GlassCard strong radius={24} padding={22} style={style}>
      <View style={styles.lockMark}>
        <LabIcon name="lock" size={15} color={goldTokens.dark} />
      </View>
      <Text style={styles.upTitle}>{title}</Text>
      <Text style={styles.upBody}>{body}</Text>
      <View style={{ marginTop: 18 }}>
        <AppButton title="Unlock from $9.99/mo" variant="gold" onPress={onUpgrade} />
      </View>
    </GlassCard>
  );
}

/** The four plans side by side for the rows that matter on this page */
export function PlansCard({
  rows,
  current,
}: {
  rows: { label: string; get: (p: PlanInfo) => string }[];
  current: PlanInfo['id'];
}) {
  return (
    <GlassCard radius={24} padding={14}>
      <View style={styles.planRow}>
        <View style={styles.planLabelCell} />
        {PLANS.map((p) => (
          <View key={p.id} style={[styles.planCell, p.id === current && (p.id === 'free' ? styles.planCellFree : styles.planCellOn)]}>
            <Text style={[styles.planName, p.id === current && { color: p.id === 'free' ? ds.purple : goldTokens.dark }]} numberOfLines={1}>
              {p.name}
            </Text>
            <Text style={styles.planPrice}>{p.price}</Text>
          </View>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} style={[styles.planRow, styles.planRowLine]}>
          <Text style={[styles.planLabelCell, styles.planLabel]}>{r.label}</Text>
          {PLANS.map((p) => {
            const v = r.get(p);
            return (
              <View key={p.id} style={styles.planCell}>
                <Text style={[styles.planVal, (v === '—' || v === 'Packs') && styles.planValOff]}>{v}</Text>
              </View>
            );
          })}
        </View>
      ))}
      <Text style={styles.planNote}>Your plan is highlighted. Everything resets each month.</Text>
    </GlassCard>
  );
}

/** Add-on packs: a quiet list. Sizes and prices only show when you tap Add. */
export function PackList({ ids, onBuy }: { ids: PackId[]; onBuy: (id: PackId) => void }) {
  const [open, setOpen] = useState<PackId | null>(null);
  const [size, setSize] = useState(0);
  const p = open ? PACKS[open] : null;
  const icon = (id: PackId): LabIconName => (id === 'deep-clips' ? 'clip' : id === 'dubbing' ? 'globe' : 'avatar');
  return (
    <>
      <GlassCard strong radius={24} padding={0}>
        {ids.map((id, i) => (
          <Pressable
            key={id}
            onPress={() => {
              tick();
              setSize(0);
              setOpen(id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Add ${PACKS[id].name}`}
            style={({ pressed }) => [styles.packRow, i < ids.length - 1 && styles.packRowLine, pressed && { opacity: 0.6 }, pointer]}
          >
            <IconBubble name={icon(id)} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={labStyles.bodyStrong}>{PACKS[id].name}</Text>
              <Text style={labStyles.small}>{PACKS[id].line}</Text>
            </View>
            <Text style={styles.packAdd}>Add</Text>
          </Pressable>
        ))}
      </GlassCard>
      <GlassSheet
        visible={!!open}
        onClose={() => setOpen(null)}
        title={p?.name ?? ''}
        subtitle="Add-on"
        footer={
          p ? (
            <AppButton
              title={`Add ${p.sizes[size].label}`}
              onPress={() => {
                const id = open!;
                setOpen(null);
                onBuy(id);
              }}
            />
          ) : null
        }
      >
        {p && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
            <Text style={styles.packBlurb}>{p.blurb}</Text>
            <View style={styles.packSizes}>
              {p.sizes.map((s, i) => (
                <Pressable
                  key={s.label}
                  onPress={() => {
                    tick();
                    setSize(i);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: size === i }}
                  style={[styles.packSize, size === i && styles.packSizeOn, pointer]}
                >
                  <Text style={[styles.packSizeLabel, size === i && { color: ds.ink }]}>{s.label}</Text>
                  <Text style={styles.packSizePrice}>{s.price}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </GlassSheet>
    </>
  );
}

/** One add-on pack (same quiet row) */
export function PackCard({ id, onBuy }: { id: PackId; onBuy: (id: PackId) => void; compact?: boolean }) {
  return <PackList ids={[id]} onBuy={onBuy} />;
}

/** On/off switch: purple when on (gold stays for Pro) */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    x.value = withTiming(value ? 1 : 0, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [value, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 20 }] }));
  return (
    <Pressable
      onPress={() => {
        tick();
        onChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      hitSlop={8}
      style={[styles.toggle, value && styles.toggleOn, pointer]}
    >
      <Animated.View style={[styles.knob, knob]} />
    </Pressable>
  );
}

/** Text tabs with a thin underline that slides */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  const [w, setW] = useState(0);
  const cell = w / options.length;
  const x = useSharedValue(0);
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  useEffect(() => {
    x.value = withTiming(idx * cell, { duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  }, [idx, cell, x]);
  const ink = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={styles.tabs} accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {options.map((o) => (
        <Pressable
          key={o.id}
          onPress={() => {
            tick();
            onChange(o.id);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.id === value }}
          style={[styles.tabCell, pointer]}
        >
          <Text style={[styles.tabText, o.id === value && styles.tabTextOn]} numberOfLines={1}>
            {o.label}
          </Text>
        </Pressable>
      ))}
      {w > 0 && <Animated.View style={[styles.tabInk, { width: cell }, ink]} />}
    </View>
  );
}

const FRAMES = [
  require('../../../assets/images/amara-creator-cover.jpg'),
  require('../../../assets/images/amara-portrait.jpg'),
  require('../../../assets/images/kemi-avatar.jpg'),
  require('../../../assets/images/zainab-avatar.jpg'),
];

/** A sample video frame: photo, soft shade, play button, length and an optional caption */
export function VideoFrame({
  frame = 0,
  seconds,
  caption,
  captionStyle,
  height = 180,
  dim,
  style,
  children,
}: {
  frame?: number;
  seconds?: number;
  caption?: string;
  captionStyle?: string;
  height?: number;
  dim?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const len = seconds != null ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : null;
  return (
    <View style={[styles.frame, { height }, style]} data-keep-colors>
      <Image source={FRAMES[frame % FRAMES.length]} style={styles.frameImg} resizeMode="cover" />
      <LinearGradient
        data-keep-colors
        colors={dim ? ['rgba(12,10,18,0.55)', 'rgba(12,10,18,0.75)'] : ['rgba(12,10,18,0)', 'rgba(12,10,18,0.55)']}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.framePlay} data-keep-colors>
        <LabIcon name="play" size={16} color="#FFFFFF" />
      </View>
      {len && (
        <View style={styles.frameLen} data-keep-colors>
          <Text style={styles.frameLenText} data-keep-colors>
            {len}
          </Text>
        </View>
      )}
      {caption ? (
        <Animated.View key={captionStyle} entering={FadeIn.duration(240)} style={styles.frameCapWrap}>
          <CaptionPreview text={caption} styleId={captionStyle ?? 'pop'} />
        </Animated.View>
      ) : null}
      {children}
    </View>
  );
}

export function CaptionPreview({ text, styleId }: { text: string; styleId: string }) {
  const words = text.split(' ');
  if (styleId === 'bold')
    return (
      <View style={styles.capBox} data-keep-colors>
        <Text style={styles.capBoxText} data-keep-colors>
          {text.toUpperCase()}
        </Text>
      </View>
    );
  if (styleId === 'karaoke')
    return (
      <Text style={styles.capPop} data-keep-colors>
        {words.map((w, i) => (
          <Text key={i} style={{ color: i === 1 ? '#F6D27A' : '#FFFFFF' }} data-keep-colors>
            {w + ' '}
          </Text>
        ))}
      </Text>
    );
  const st =
    styleId === 'clean' ? styles.capClean : styleId === 'type' ? styles.capType : styleId === 'minimal' ? styles.capMin : styles.capPop;
  return (
    <Text style={st} data-keep-colors>
      {styleId === 'minimal' ? text.toLowerCase() : styleId === 'pop' ? text.toUpperCase() : text}
    </Text>
  );
}

/** While a job runs: a slim moving line and one status line at a time */
export function WorkingCard({ title, steps, step }: { title: string; steps: string[]; step: number }) {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
  }, [x]);
  const bar = useAnimatedStyle(() => ({ left: `${-30 + x.value * 130}%` }));
  const now = steps[Math.min(Math.max(step, 0), steps.length - 1)];
  return (
    <GlassCard strong radius={24} padding={22}>
      <Text style={styles.kicker}>Working</Text>
      <Text style={styles.upTitle}>{title}</Text>
      <View style={[styles.sweepTrack, { marginTop: 18 }]}>
        <Animated.View style={[styles.sweepBar, bar]} />
      </View>
      <Animated.Text key={now} entering={FadeIn.duration(250)} style={styles.workingText}>
        {now}…
      </Animated.Text>
      <Text style={styles.workingStep}>
        Step {Math.min(step + 1, steps.length)} of {steps.length}
      </Text>
    </GlassCard>
  );
}

/** Run a pretend job: steps tick over, then done */
export function useFakeJob(stepCount: number, ms = 750) {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (step < 0 || step >= stepCount) return;
    const t = setTimeout(() => setStep((s) => s + 1), ms);
    return () => clearTimeout(t);
  }, [step, stepCount, ms]);
  return { step, running: step >= 0 && step < stepCount, done: step >= stepCount, start: () => setStep(0), reset: () => setStep(-1), finish: () => setStep(stepCount) };
}

export const labStyles = StyleSheet.create({
  card: { marginTop: 14 },
  rowGap: { gap: 12 },
  body: { fontSize: 14, lineHeight: 20, color: ds.text2 },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: ds.ink },
  small: { fontSize: 12.5, lineHeight: 17, color: ds.text3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 140, width: '100%', maxWidth: 640, alignSelf: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 28, marginBottom: 12, paddingHorizontal: 2 },
  section: { fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: ds.text3 },
  proText: { fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: goldTokens.dark },

  proChip: { paddingHorizontal: 8, height: 22, justifyContent: 'center', borderRadius: 999, backgroundColor: goldTokens.light, borderWidth: 1, borderColor: goldTokens.border },
  proChipText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, color: goldTokens.dark },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 7, height: 20, justifyContent: 'center', borderRadius: 6, borderWidth: 1 },
  chipGreen: { backgroundColor: ds.greenBg },
  chipGrey: { backgroundColor: 'rgba(23, 20, 32, 0.06)' },
  chipText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },

  iconBubble: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23, 20, 32, 0.045)' },
  iconBubbleGold: { backgroundColor: goldTokens.light },

  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  kicker: { fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, color: ds.text3, textTransform: 'uppercase' },
  hero: { paddingTop: 8, paddingHorizontal: 2, paddingBottom: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroTitle: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -1, color: ds.ink, marginTop: 10 },
  heroBody: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 8 },

  meterTrack: { height: 4, borderRadius: 4, backgroundColor: 'rgba(23, 20, 32, 0.07)', overflow: 'hidden' },
  meterFill: { height: 4, borderRadius: 4, backgroundColor: ds.purple },
  sweepTrack: { height: 2, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(23, 20, 32, 0.08)' },
  sweepBar: { position: 'absolute', top: 0, bottom: 0, width: '30%', borderRadius: 2, backgroundColor: ds.purple },
  workingText: { fontSize: 14, color: ds.text2, marginTop: 12 },
  workingStep: { fontSize: 12, color: ds.text3, marginTop: 4 },
  lockMark: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: goldTokens.light },
  allowRow: { gap: 8 },
  allowHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  allowLabel: { fontSize: 14, fontWeight: '600', color: ds.ink },
  allowNum: { fontSize: 16, fontWeight: '600', color: ds.ink, fontVariant: ['tabular-nums'] },
  allowOf: { fontSize: 12.5, fontWeight: '600', color: ds.text3 },

  upHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  upTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, color: ds.ink, marginTop: 10 },
  upBody: { fontSize: 14.5, lineHeight: 21, color: ds.text2, marginTop: 6 },
  upPlans: { flexDirection: 'row', gap: 8, marginVertical: 14 },
  upPlan: { flex: 1, borderRadius: 14, paddingVertical: 10, alignItems: 'center', backgroundColor: 'rgba(255, 255, 255, 0.7)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.95)' },
  upPlanOn: { backgroundColor: goldTokens.light, borderColor: goldTokens.border },
  upPlanName: { fontSize: 12.5, fontWeight: '800', color: ds.ink },
  upPlanPrice: { fontSize: 12, fontWeight: '700', color: ds.text3, marginTop: 2 },

  planRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  planRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23, 20, 32, 0.08)' },
  planLabelCell: { flex: 1.5, paddingRight: 6 },
  planLabel: { fontSize: 12.5, fontWeight: '700', color: ds.text2 },
  planCell: { flex: 1, alignItems: 'center', paddingVertical: 4, borderRadius: 10 },
  planCellOn: { backgroundColor: goldTokens.light },
  planCellFree: { backgroundColor: ds.lavender },
  planName: { fontSize: 11.5, fontWeight: '800', color: ds.ink },
  planPrice: { fontSize: 10.5, fontWeight: '700', color: ds.text3 },
  planVal: { fontSize: 12.5, fontWeight: '800', color: ds.ink, textAlign: 'center' },
  planValOff: { color: ds.text3, fontWeight: '600' },
  planNote: { fontSize: 11.5, color: ds.text3, marginTop: 8, textAlign: 'center' },

  packHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 15 },
  packRowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.10)' },
  packAdd: { fontSize: 14, fontWeight: '600', color: ds.purple },
  packName: { fontSize: 18, fontWeight: '700', letterSpacing: -0.3, color: ds.ink, marginTop: 8 },
  packBlurb: { fontSize: 14, lineHeight: 20, color: ds.text2, marginTop: 6 },
  packSizes: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 14 },
  packSize: { flex: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  packSizeOn: { borderColor: ds.ink },
  packSizeLabel: { fontSize: 14, fontWeight: '600', color: ds.text2 },
  packSizePrice: { fontSize: 12, fontWeight: '700', color: ds.text3, marginTop: 2 },
  packNote: { fontSize: 11.5, color: ds.text3, marginTop: 8, textAlign: 'center' },

  toggle: { width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: 'rgba(23, 20, 32, 0.14)' },
  toggleOn: { backgroundColor: ds.purple },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.14)' },
  tabInk: { position: 'absolute', left: 0, bottom: -1, height: 2, backgroundColor: ds.ink },
  tabCell: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 42, paddingHorizontal: 4 },
  tabText: { fontSize: 14, fontWeight: '600', color: ds.text3 },
  tabTextOn: { color: ds.ink },

  frameImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  frame: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#1E1A2B', justifyContent: 'flex-end' },
  framePlay: { position: 'absolute', top: '50%', left: '50%', width: 40, height: 40, marginLeft: -20, marginTop: -20, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.28)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  frameLen: { position: 'absolute', top: 10, right: 10, paddingHorizontal: 7, height: 22, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(12,10,18,0.6)' },
  frameLenText: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  frameCapWrap: { alignItems: 'center', paddingHorizontal: 12, paddingBottom: 16 },
  capPop: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  capClean: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', textAlign: 'center', backgroundColor: 'rgba(12,10,18,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  capType: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', textAlign: 'center', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  capMin: { fontSize: 15, fontWeight: '600', color: '#FFFFFF', textAlign: 'center', letterSpacing: 0.4 },
  capBox: { backgroundColor: '#5B3EE8', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  capBoxText: { fontSize: 16, fontWeight: '900', color: '#FFFFFF' },

  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepDot: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23, 20, 32, 0.08)' },
  stepDotDone: { backgroundColor: ds.greenFill },
  stepDotNow: { backgroundColor: ds.purple },
  stepText: { fontSize: 13.5, fontWeight: '700', color: ds.ink },
});

/** A glass row that leads into Video Lab or Viral Coach from other pages */
export function LabEntryCard({
  icon,
  title,
  body,
  chip,
  onPress,
  style,
}: {
  icon: LabIconName;
  title: string;
  body: string;
  chip?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={() => {
        tick();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [style, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }, pointer]}
    >
      <GlassCard strong radius={22} padding={14}>
        <View style={labStyles.row}>
          <IconBubble name={icon} size={42} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={labStyles.bodyStrong}>{title}</Text>
              {chip ? <Chip label={chip} /> : null}
            </View>
            <Text style={[labStyles.small, { marginTop: 2 }]}>{body}</Text>
          </View>
          <LabIcon name="arrow" size={18} />
        </View>
      </GlassCard>
    </Pressable>
  );
}
