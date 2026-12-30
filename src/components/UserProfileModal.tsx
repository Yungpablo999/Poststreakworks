import { deleteMyVoice, useMyVoice } from '../config/myVoice';
import { REMINDER_TIMES, disableReminder, enableReminder, remindersSupported, timeLabel, useReminder } from '../config/reminders';
import React, { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Text, TextInput } from './ui/AppText';
import { AppButton } from './ui/AppButton';
import { AppToast } from './ui/AppToast';
import { AutoGrowInput } from './ui/AutoGrowInput';
import { GlassSheet } from './glass/GlassSheet';
import { GlassCard } from './glass/GlassCard';
import { PlatformRow } from './onboarding/PlatformRow';
import { PlatformLogo, type PlatformLogoType } from './onboarding/PlatformLogo';
import { ds, goldTokens } from '../theme/colors';
import { THEMES, THEME_NAMES, getMode, setTheme } from '../theme/appearance';
import { setAIConsent, useConsent as useAIConsent } from '../config/consent';
import { isDeleteConfirmed } from '../api/account';
import { openLegalPage } from '../compliance/legal';
import { STORE_NAMES, openManageSubscription, storesToManage } from '../compliance/subscriptions';
import { planLabel, type PaidPlan } from '../config/plan';
import { AccountActionsContext } from './accountActions';
import { JarvisMemory } from './jarvis/JarvisMemory';
import { MAX_NICHES, NICHES, nicheId, nicheLabel } from '../config/niches';
import { saveCreatorBrain, useCreatorBrain } from '../config/creatorBrain';
import { DEMO_SCREENS_ENABLED, PAYMENTS_TEST, PLANS_PAGE, STAGE_2_ENABLED } from '../config/features';
import { consentStore, useConsent } from '../consent/consentStore';
import { usePlatforms } from '../hooks/usePlatforms';
import { useConnect } from '../hooks/useConnect';
import { useCreators } from '../api/creators';
import { useActiveCreator } from '../creators/activeCreator';
import { CreatorsSection } from './creators/CreatorsSection';
import { describeEmailPrefError, getProductEmails, setProductEmails } from '../api/emailPreferences';

// "Your profile": one glass sheet for every creator (free or Pro, new or
// returning). Tabs: Profile (photo, name, what you make, topics), Accounts
// (connect where you post) and Settings (emails, privacy, sign out). The badge tab
// is Stage 2 (Creator Passport) and stays hidden until then.
// The hero card updates live while you type; one button saves (or closes).

export interface UserProfileData {
  name: string;
  handle: string;
  bio: string;
  niche: string;
  tier?: 'free' | 'pro' | 'founding';
  /** Which paid plan a Pro creator is on; empty for Pro time from a gift or a referral */
  paidTier?: PaidPlan | null;
  /** The App Store or Google Play sold the plan, so only the store can cancel it */
  storePlan?: boolean;
  /** Bought on the website: no store may sell another beside it */
  webPlan?: boolean;
  userPersona?: 'returning' | 'new';
  avatarId?: string;
  avatarSource?: any;
  customAvatarUri?: string;
  streakCount: number;
  level: number;
  xp: number;
  postsCount?: number;
  tiktokHandle?: string;
  instagramHandle?: string;
  youtubeHandle?: string;
  facebookHandle?: string;
  threadsHandle?: string;
  pinterestHandle?: string;
  xHandle?: string;
  connectedPlatforms?: string[];
  niches: string[];
  isVerified?: boolean;
  portfolioUrl?: string;
}

/**
 * A signed-in creator before they fill anything in (App.tsx starts here; the name, handle and photo
 * come from their account). Nothing is made up: the bio and "what you make" start empty.
 */
export const NEW_CREATOR_PROFILE: UserProfileData = {
  name: '',
  handle: '',
  bio: '',
  niche: '',
  tier: 'free',
  userPersona: 'new',
  streakCount: 1,
  level: 1,
  xp: 0,
  postsCount: 0,
  connectedPlatforms: [],
  niches: [],
};

export const formatCompactStat = (val: number | undefined | null): string => {
  if (val === undefined || val === null) return '0';
  if (val >= 1000000) return (val / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (val >= 1000) return (val / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return val.toString();
};

export const CREATOR_AVATARS = [
  { id: 'ghost', name: 'Ghost', source: require('../../assets/images/jarvis-ghost-clean.png'), tag: 'MASCOT' },
  { id: 'elena', name: 'Elena Rostova', source: require('../../assets/images/elena-avatar.jpg'), tag: 'LIFESTYLE' },
  { id: 'amara', name: 'Amara Okafor', source: require('../../assets/images/amara-avatar.jpg'), tag: 'TECH' },
  { id: 'david', name: 'David Adebayo', source: require('../../assets/images/david-avatar.jpg'), tag: 'CREATOR' },
  { id: 'kemi', name: 'Kemi Alabi', source: require('../../assets/images/kemi-avatar.jpg'), tag: 'STORY' },
  { id: 'marcus', name: 'Marcus Vance', source: require('../../assets/images/marcus-avatar.jpg'), tag: 'FITNESS' },
  { id: 'tomi', name: 'Tomiwa Kuti', source: require('../../assets/images/tomi-avatar.jpg'), tag: 'COMEDY' },
  { id: 'zainab', name: 'Zainab Bello', source: require('../../assets/images/zainab-avatar.jpg'), tag: 'BEAUTY' },
];

const ACCOUNTS: { id: PlatformLogoType; name: string }[] = [
  { id: 'linkedin', name: 'LinkedIn' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'instagram', name: 'Instagram' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'facebook', name: 'Facebook' },
  { id: 'threads', name: 'Threads' },
];

const BIO_MAX = 150;
const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
const smooth = { duration: 260, easing: Easing.out(Easing.cubic) };
const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

// ─── Settings (kept for the session until there's a backend) ───────────────
type Prefs = { vibration: boolean };
let prefs: Prefs = { vibration: true };
const prefListeners = new Set<() => void>();
const setPrefs = (p: Prefs) => {
  prefs = p;
  prefListeners.forEach((l) => l());
};
const subscribePrefs = (l: () => void) => {
  prefListeners.add(l);
  return () => prefListeners.delete(l);
};

// ─── Small pieces ───────────────────────────────────────────────────────────
type Tab = 'profile' | 'accounts' | 'badge' | 'settings';
const TAB_LABELS: Record<Tab, string> = { profile: 'Profile', accounts: 'Accounts', badge: 'Badge', settings: 'Settings' };

function Tabs({ tabs, value, onChange }: { tabs: Tab[]; value: Tab; onChange: (t: Tab) => void }) {
  const [w, setW] = useState(0);
  const idx = tabs.indexOf(value);
  const cell = w / tabs.length;
  const x = useSharedValue(0);
  useEffect(() => {
    if (cell > 0) x.value = withTiming(idx * cell, smooth);
  }, [idx, cell, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      style={styles.tabs}
      accessibilityRole="tablist"
      onLayout={(e) => {
        const nw = e.nativeEvent.layout.width - 8;
        if (Math.abs(nw - w) > 1) {
          setW(nw);
          x.value = idx * (nw / tabs.length);
        }
      }}
    >
      {cell > 0 && <Animated.View pointerEvents="none" style={[styles.tabPill, { width: cell }, pill]} />}
      {tabs.map((t) => {
        const on = t === value;
        return (
          <Pressable
            key={t}
            onPress={() => {
              tick();
              onChange(t);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, pointer]}
          >
            <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
              {TAB_LABELS[t]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PersonIcon = ({ size = 34, color = ds.purple }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="8" r="4" stroke={color} strokeWidth={2} />
    <Path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

const CheckIcon = ({ size = 12, color = '#FFFFFF' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M20 6L9 17l-5-5" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/** The profile photo with a soft breathing glow (gold ring for Pro). */
function HeroAvatar({ source, pro }: { source: any; pro: boolean }) {
  const reduceMotion = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    glow.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [reduceMotion, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.35 + glow.value * 0.35, transform: [{ scale: 1 + glow.value * 0.06 }] }));
  const tint = pro ? ds.gold : ds.purple;
  return (
    <View style={styles.heroAvatarWrap}>
      <Animated.View pointerEvents="none" style={[styles.heroGlow, { backgroundColor: pro ? 'rgba(242, 193, 78, 0.35)' : 'rgba(91, 62, 232, 0.28)' }, glowStyle]} />
      <View style={[styles.heroRing, { borderColor: tint }]}>
        {source ? (
          <Animated.Image key={typeof source === 'object' && 'uri' in source ? source.uri : String(source)} entering={FadeIn.duration(260)} source={source} style={styles.heroImg} resizeMode="cover" />
        ) : (
          <View style={[styles.heroImg, styles.heroEmpty]}>
            <PersonIcon />
          </View>
        )}
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statVal}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Input({ value, onChangeText, placeholder, autoCapitalize, label }: { value: string; onChangeText: (t: string) => void; placeholder: string; autoCapitalize?: 'none' | 'words'; label: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[styles.inputBox, focus && styles.inputBoxFocus]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={ds.text3}
        selectionColor={ds.purple}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        accessibilityLabel={label}
        style={styles.input}
      />
    </View>
  );
}

function TopicChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(on ? 1 : 0, smooth);
  }, [on, p]);
  const fill = useAnimatedStyle(() => ({ opacity: p.value }));
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }} style={({ pressed }) => [styles.chip, pointer, pressed && { transform: [{ scale: 0.96 }] }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.chipOn, fill]} />
      {on ? (
        <Animated.View entering={FadeIn.duration(180)}>
          <CheckIcon size={11} color="#FFFFFF" />
        </Animated.View>
      ) : (
        <Svg width={11} height={11} viewBox="0 0 24 24" fill="none">
          <Path d="M12 5v14M5 12h14" stroke={ds.text2} strokeWidth={2.8} strokeLinecap="round" />
        </Svg>
      )}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(value ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [value, p]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: 2 + p.value * 20 }] }));
  const on = useAnimatedStyle(() => ({ opacity: p.value }));
  return (
    <Pressable
      onPress={() => {
        tick();
        onChange(!value);
      }}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      style={[styles.switch, pointer]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.switchOn, on]} />
      <Animated.View style={[styles.knob, knob]} />
    </Pressable>
  );
}

function SettingRow({ title, body, value, onChange }: { title: string; body: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.setRow}>
      <View style={styles.flex}>
        <Text style={styles.setTitle}>{title}</Text>
        <Text style={styles.setBody}>{body}</Text>
      </View>
      <Toggle value={value} onChange={onChange} label={title} />
    </View>
  );
}

// Daily check-in reminder: real, set on the phone (see config/reminders)
function CheckInReminderRow() {
  const r = useReminder();
  if (!remindersSupported) return null;
  const toggle = (on: boolean) => {
    if (on) enableReminder(r.hour, r.minute);
    else disableReminder();
  };
  return (
    <>
      <View style={styles.setRow}>
        <View style={styles.flex}>
          <Text style={styles.setTitle}>Daily check-in reminder</Text>
          <Text style={styles.setBody}>
            {r.blocked
              ? 'Notifications are off for PostStreak in your phone’s Settings'
              : r.enabled
                ? `Every day at ${timeLabel(r.hour, r.minute)}`
                : 'A gentle nudge once a day'}
          </Text>
        </View>
        <Toggle value={r.enabled} onChange={toggle} label="Daily check-in reminder" />
      </View>
      {r.enabled ? (
        <View style={styles.remTimes}>
          {REMINDER_TIMES.map((t) => {
            const on = t.hour === r.hour && t.minute === r.minute;
            return (
              <Pressable
                key={t.label}
                onPress={() => {
                  tick();
                  enableReminder(t.hour, t.minute);
                }}
                style={[styles.remChip, on && styles.remChipOn, pointer]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${t.label}, ${timeLabel(t.hour, t.minute)}`}
              >
                <Text style={[styles.remChipText, on && styles.remChipTextOn]}>{timeLabel(t.hour, t.minute)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.setLine} />
    </>
  );
}

// Appearance: Light or Dark. Saved on this device; the app redraws straight away.
function AppearanceRow() {
  const theme = getMode();
  return (
    <>
      <View style={styles.setRow}>
        <View style={styles.flex}>
          <Text style={styles.setTitle}>Theme</Text>
        </View>
      </View>
      <View style={styles.remTimes} accessibilityRole="radiogroup" accessibilityLabel="Theme">
        {THEMES.map((t) => {
          const on = t === theme;
          return (
            <Pressable
              key={t}
              testID={`theme-${t}`}
              onPress={() => {
                if (on) return;
                tick();
                setTheme(t);
              }}
              style={[styles.remChip, on && styles.remChipOn, pointer]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${THEME_NAMES[t]} theme`}
            >
              <Text style={[styles.remChipText, on && styles.remChipTextOn]}>{THEME_NAMES[t]}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

// Delete my voice: shown once a voice is set up; asks before deleting
function DeleteVoiceRow() {
  const v = useMyVoice();
  const [sure, setSure] = useState(false);
  if (v.status === 'none') return null;
  return (
    <>
      <View style={styles.setLine} />
      <View style={styles.setRow}>
        <View style={styles.flex}>
          <Text style={styles.setTitle}>Your voice</Text>
          <Text style={styles.setBody}>
            {sure ? 'This deletes your recordings and AI voice. You can set it up again later.' : v.status === 'ready' ? 'Ready for voiceovers' : 'Being prepared'}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            if (!sure) return setSure(true);
            deleteMyVoice();
            setSure(false);
          }}
          style={[styles.delBtn, sure && styles.delBtnSure, pointer]}
          accessibilityRole="button"
          accessibilityLabel={sure ? 'Yes, delete my voice' : 'Delete my voice'}
        >
          <Text style={[styles.delText, sure && styles.delTextSure]}>{sure ? 'Yes, delete' : 'Delete'}</Text>
        </Pressable>
      </View>
    </>
  );
}

/** A tappable settings row (opens a page or starts an action) */
function LinkRow({ title, body, onPress, danger, testID }: { title: string; body?: string; onPress: () => void; danger?: boolean; testID?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} testID={testID} style={({ pressed }) => [styles.setRow, pointer, pressed && { opacity: 0.7 }]}>
      <View style={styles.flex}>
        <Text style={[styles.setTitle, danger && { color: '#B91C1C' }]}>{title}</Text>
        {body ? <Text style={styles.setBody}>{body}</Text> : null}
      </View>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
        <Path d="M9 6l6 6-6 6" stroke={danger ? '#B91C1C' : ds.text3} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

// ─── The sheet ──────────────────────────────────────────────────────────────
export interface UserProfileModalProps {
  visible: boolean;
  onClose: () => void;
  onLogout?: () => void;
  /** Permanently deletes the account; resolves to an error message, or null when it worked */
  onDeleteAccount?: (typed: string) => Promise<string | null>;
  initialProfile?: Partial<UserProfileData>;
  /** Older callers pass 'socials' / 'verification'; they map to Accounts / Badge. */
  initialSubTab?: 'profile' | 'socials' | 'verification' | 'settings' | 'accounts';
  onSaveProfile?: (updatedProfile: UserProfileData) => void;
}


const toTab = (t?: UserProfileModalProps['initialSubTab']): Tab => {
  if (t === 'socials' || t === 'accounts') return 'accounts';
  if (t === 'settings') return 'settings';
  if (t === 'verification') return STAGE_2_ENABLED ? 'badge' : 'profile';
  return 'profile';
};

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ visible, onClose, onLogout: onLogoutProp, onDeleteAccount: onDeleteAccountProp, initialProfile, initialSubTab, onSaveProfile }) => {
  // Screens open this sheet themselves (Home's avatar on iPhone); App.tsx provides sign-out and
  // deletion for all of them, so Delete account is always there for a signed-in creator.
  const accountActions = useContext(AccountActionsContext);
  const onLogout = onLogoutProp ?? accountActions.onLogout;
  const onDeleteAccount = onDeleteAccountProp ?? accountActions.onDeleteAccount;
  // A Studio owner working as one of their creators. What belongs to the owner's own account is left out meanwhile
  const workingAs = useActiveCreator();
  const hasCreators = useCreators().creators.length > 0;
  const isPro = initialProfile?.tier === 'pro' || initialProfile?.tier === 'founding';
  const planName = planLabel(initialProfile);
  const storePlan = initialProfile?.storePlan === true;
  const isNew = (initialProfile?.userPersona ?? 'new') === 'new';
  const consent = useConsent();
  const tabs: Tab[] = STAGE_2_ENABLED ? ['profile', 'accounts', 'badge', 'settings'] : ['profile', 'accounts', 'settings'];

  const [tab, setTab] = useState<Tab>(toTab(initialSubTab));
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [bio, setBio] = useState('');
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [customUri, setCustomUri] = useState<string | null>(null);
  const savedNiches = (initialProfile?.niches ?? []).map(nicheId);
  // null until the creator taps one: niches that load while the sheet is open still show
  const [pickedNiches, setNiches] = useState<string[] | null>(null);
  const niches = pickedNiches ?? savedNiches;
  const learn = useCreatorBrain().learn ?? true; // on until the creator switches it off
  const [connected, setConnected] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [deleting, setDeleting] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [deleteTyped, setDeleteTyped] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Set synchronously so a fast second tap cannot send a second delete before the state updates
  const deleteBusy = useRef(false);
  // null until the backend answers; the row stays hidden if it cannot be loaded
  const [productEmails, setProductEmailsState] = useState<boolean | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settings = useSyncExternalStore(subscribePrefs, () => prefs, () => prefs);
  const aiConsent = useAIConsent();

  // Fresh copy of the profile each time the sheet opens
  useEffect(() => {
    if (!visible) return;
    setTab(toTab(initialSubTab));
    setName(initialProfile?.name ?? '');
    setHandle(initialProfile?.handle ?? '');
    setNiche(initialProfile?.niche ?? '');
    setBio(initialProfile?.bio ?? '');
    setAvatarId(initialProfile?.avatarId ?? null);
    setCustomUri(initialProfile?.customAvatarUri ?? null);
    setNiches(null);
    setConnected(initialProfile?.connectedPlatforms ?? []);
    setConfirmOut(false);
    setToast(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || workingAs) return; // those emails come to the owner, by the owner's own choice
    let live = true;
    getProductEmails().then((v) => live && setProductEmailsState(v)).catch(() => {});
    return () => { live = false; };
  }, [visible, workingAs]);

  const changeProductEmails = (next: boolean) => {
    const before = productEmails;
    setProductEmailsState(next);
    setProductEmails(next).then(setProductEmailsState).catch((e) => {
      setProductEmailsState(before);
      showToast(describeEmailPrefError(e));
    });
  };

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (outTimer.current) clearTimeout(outTimer.current);
    },
    []
  );

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  // Accounts are the real connections from the backend, the same as the onboarding connect screen
  const { isConnected } = usePlatforms();
  const connect = useConnect(isConnected);
  useEffect(() => {
    if (connect.message) showToast(connect.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connect.message]);

  const cleanHandle = (h: string) => {
    const t = h.replace(/\s+/g, '').replace(/^@+/, '');
    return t ? `@${t}` : initialProfile?.handle ?? '';
  };

  const avatarSource = customUri
    ? { uri: customUri }
    : avatarId
      ? CREATOR_AVATARS.find((a) => a.id === avatarId)?.source ?? null
      : null;

  const build = (overrides: Partial<UserProfileData> = {}): UserProfileData => ({
    ...(initialProfile as UserProfileData),
    name: name.trim() || initialProfile?.name || '',
    handle: cleanHandle(handle),
    niche: niche.trim(),
    bio: bio.trim(),
    avatarId: customUri ? 'custom' : avatarId ?? undefined,
    avatarSource: avatarSource ?? undefined,
    customAvatarUri: customUri ?? undefined,
    niches,
    connectedPlatforms: ACCOUNTS.filter((a) => isConnected(a.id)).map((a) => a.id),
    streakCount: initialProfile?.streakCount ?? 1,
    level: initialProfile?.level ?? 1,
    xp: initialProfile?.xp ?? 0,
    ...overrides,
  });

  const nichesChanged = niches.join('|') !== savedNiches.join('|');
  const dirty =
    name.trim() !== (initialProfile?.name ?? '') ||
    cleanHandle(handle) !== (initialProfile?.handle ?? '') ||
    niche.trim() !== (initialProfile?.niche ?? '') ||
    bio.trim() !== (initialProfile?.bio ?? '') ||
    (avatarId ?? null) !== (initialProfile?.avatarId ?? null) ||
    (customUri ?? null) !== (initialProfile?.customAvatarUri ?? null) ||
    nichesChanged;

  const save = () => {
    if (dirty) {
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (nichesChanged) saveCreatorBrain({ niches });
      onSaveProfile?.(build());
    }
    onClose();
  };

  // Accounts connect on the spot (nothing to save)
  const toggleAccount = async (id: string) => {
    const n = ACCOUNTS.find((a) => a.id === id)?.name ?? id;
    const outcome = await connect.toggle(id);
    if (outcome === 'connected') showToast(`${n} connected`);
    else if (outcome === 'disconnected') showToast(`${n} removed`);
  };

  const pickAvatar = (id: string) => {
    tick();
    setAvatarId(id);
    setCustomUri(null);
  };

  const uploadPhoto = () => {
    tick();
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          setCustomUri(String(reader.result));
          showToast('Photo added');
        };
        reader.readAsDataURL(file);
      };
      input.click();
      return;
    }
    ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 })
      .then((res) => {
        if (!res.canceled && res.assets?.[0]?.uri) {
          setCustomUri(res.assets[0].uri);
          showToast('Photo added');
        }
      })
      .catch(() => showToast('Couldn’t open your photos. Try again.'));
  };

  const toggleNiche = (n: string) => {
    tick();
    if (niches.includes(n)) {
      if (niches.length === 1) {
        showToast('Keep at least one');
        return;
      }
      setNiches(niches.filter((x) => x !== n));
    } else if (niches.length >= MAX_NICHES) showToast(`Pick up to ${MAX_NICHES}`);
    else setNiches([...niches, n]);
  };

  const signOut = () => {
    if (!confirmOut) {
      tick();
      setConfirmOut(true);
      if (outTimer.current) clearTimeout(outTimer.current);
      outTimer.current = setTimeout(() => setConfirmOut(false), 3500);
      return;
    }
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onClose();
    onLogout?.();
  };

  const submitDelete = async () => {
    if (!onDeleteAccount || deleteBusy.current || !isDeleteConfirmed(deleteTyped)) return;
    deleteBusy.current = true;
    setDeleting('busy');
    setDeleteError(null);
    let error: string | null;
    try {
      error = await onDeleteAccount(deleteTyped);
    } catch {
      error = 'We could not delete your account. Nothing was lost; please try again.';
    } finally {
      deleteBusy.current = false;
    }
    if (error) {
      setDeleteError(error);
      setDeleting('confirm');
      return;
    }
    onClose();
  };

  const posts = initialProfile?.postsCount ?? 0;
  const displayName = name.trim() || 'Your name';
  const displayHandle = cleanHandle(handle);

  // ── Tabs ──
  const profileTab = (
    <>
      <GlassCard strong radius={26} padding={18}>
        <View style={styles.heroTop}>
          <HeroAvatar source={avatarSource} pro={isPro} />
          <View style={styles.flex}>
            <Text style={styles.heroName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.heroHandle} numberOfLines={1}>
              {displayHandle}
            </Text>
            {niche.trim() ? (
              <Text style={styles.heroNiche} numberOfLines={2}>
                {niche.trim()}
              </Text>
            ) : null}
          </View>
        </View>
        {/* Posts, level and XP are sample numbers (nothing counts them yet): out of v1 (src/config/features.ts) */}
        {DEMO_SCREENS_ENABLED && (
          <>
            <View style={styles.stats}>
              <Stat value={formatCompactStat(posts)} label={posts === 1 ? 'Post' : 'Posts'} />
              <View style={styles.statLine} />
              <Stat value={String(initialProfile?.level ?? 1)} label="Level" />
              <View style={styles.statLine} />
              <Stat value={formatCompactStat(initialProfile?.xp ?? 0)} label="XP" />
            </View>
            {isNew ? <Text style={styles.heroNote}>Your numbers fill in as you post.</Text> : null}
          </>
        )}
      </GlassCard>

      {/* Studio plan only: it shows nothing to anyone else */}
      <CreatorsSection />

      {/* These are kept on the phone for the owner only: a creator is renamed under Creators */}
      {!workingAs && (
      <>
      <Text style={styles.section}>Photo</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatars}>
        <Pressable onPress={uploadPhoto} accessibilityRole="button" accessibilityLabel="Upload a photo" style={({ pressed }) => [styles.avItem, pointer, pressed && { transform: [{ scale: 0.95 }] }]}>
          <View style={[styles.avCircle, styles.avUpload, customUri ? styles.avSelected : null]}>
            {customUri ? (
              <Image source={{ uri: customUri }} style={styles.avImg} resizeMode="cover" />
            ) : (
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <Rect x="3" y="6" width="18" height="14" rx="3" stroke={ds.purple} strokeWidth={2} />
                <Circle cx="12" cy="13" r="3.5" stroke={ds.purple} strokeWidth={2} />
                <Path d="M9 6l1.5-2.5h3L15 6" stroke={ds.purple} strokeWidth={2} strokeLinejoin="round" />
              </Svg>
            )}
            {customUri ? (
              <Animated.View entering={FadeIn.duration(200)} style={styles.avCheck}>
                <CheckIcon size={9} />
              </Animated.View>
            ) : null}
          </View>
          <Text style={[styles.avName, customUri ? styles.avNameOn : null]}>{customUri ? 'Yours' : 'Upload'}</Text>
        </Pressable>
        {CREATOR_AVATARS.map((av) => {
          const on = !customUri && avatarId === av.id;
          return (
            <Pressable key={av.id} onPress={() => pickAvatar(av.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={av.name} style={({ pressed }) => [styles.avItem, pointer, pressed && { transform: [{ scale: 0.95 }] }]}>
              <View style={[styles.avCircle, on && styles.avSelected]}>
                <Image source={av.source} style={styles.avImg} resizeMode="cover" />
                {on ? (
                  <Animated.View entering={FadeIn.duration(200)} style={styles.avCheck}>
                    <CheckIcon size={9} />
                  </Animated.View>
                ) : null}
              </View>
              <Text style={[styles.avName, on && styles.avNameOn]} numberOfLines={1}>
                {av.name.split(' ')[0]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" label="Name" />
      </Field>
      <Field label="Username">
        <Input value={handle} onChangeText={setHandle} placeholder="@yourname" autoCapitalize="none" label="Username" />
      </Field>
      <Field label="What you make">
        <Input value={niche} onChangeText={setNiche} placeholder="e.g. Dance videos from Lagos" label="What you make" />
      </Field>
      <Field label="About you" hint={`${bio.length}/${BIO_MAX}`}>
        <View style={styles.inputBox}>
          <AutoGrowInput value={bio} onChangeText={(t) => setBio(t.slice(0, BIO_MAX))} placeholder="A line or two about you" minHeight={44} maxLength={BIO_MAX} accessibilityLabel="About you" style={styles.bioInput} />
        </View>
      </Field>
      </>
      )}

      <Text style={styles.section}>{workingAs ? 'Niches' : 'Your niches'}</Text>
      <Text style={styles.sectionSub}>Jarvis uses these to suggest ideas. Pick up to {MAX_NICHES}.</Text>
      <View style={styles.chips}>
        {Array.from(new Set([...NICHES.map((n) => n.id), ...savedNiches])).map((n) => (
          <TopicChip key={n} label={nicheLabel(n)} on={niches.includes(n)} onPress={() => toggleNiche(n)} />
        ))}
      </View>
      {accountActions.onTeachJarvis ? (
        <Pressable
          onPress={() => {
            tick();
            onClose();
            accountActions.onTeachJarvis?.();
          }}
          accessibilityRole="button"
          accessibilityLabel="Teach Jarvis about you"
          hitSlop={8}
          style={({ pressed }) => [styles.teach, pointer, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.teachText}>Teach Jarvis about you: topics, goal and voice</Text>
        </Pressable>
      ) : null}
    </>
  );

  const nConnected = ACCOUNTS.filter((a) => isConnected(a.id)).length;
  const accountsTab = (
    <>
      <GlassCard strong radius={22} padding={14}>
        <View style={styles.logoRow}>
          {ACCOUNTS.map((a) => (
            <View key={a.id} style={{ opacity: isConnected(a.id) ? 1 : 0.3 }}>
              <PlatformLogo type={a.id} size={26} />
            </View>
          ))}
        </View>
        <ProgressBar value={nConnected / ACCOUNTS.length} />
        <Text style={styles.summary}>{nConnected === 0 ? 'None connected yet. One is enough to start.' : `${nConnected} of ${ACCOUNTS.length} connected`}</Text>
      </GlassCard>
      <View style={styles.list}>
        {ACCOUNTS.map((a) => {
          const on = isConnected(a.id);
          const h = (initialProfile as Record<string, unknown> | undefined)?.[`${a.id}Handle`];
          return <PlatformRow key={a.id} name={a.name} logo={a.id} description={on ? (typeof h === 'string' && h) || 'Connected' : `Sign in with ${a.name}`} connected={on} onToggle={() => { void toggleAccount(a.id); }} />;
        })}
      </View>
      <View style={styles.privacy}>
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
          <Rect x="5" y="11" width="14" height="10" rx="2.5" stroke={ds.purple} strokeWidth={2} />
          <Path d="M8 11V8a4 4 0 118 0v3" stroke={ds.purple} strokeWidth={2} strokeLinecap="round" />
        </Svg>
        <Text style={styles.privacyText}>We only read your stats. Nothing is posted without you, and you can disconnect any time.</Text>
      </View>
    </>
  );

  // Stage 2 (Creator Passport): the badge checklist, built from real profile state
  const steps = [
    { id: 'photo', label: 'Add a photo', done: !!avatarSource, go: 'profile' as Tab },
    { id: 'bio', label: 'Write a line about you', done: bio.trim().length >= 10, go: 'profile' as Tab },
    { id: 'account', label: 'Connect an account', done: nConnected > 0, go: 'accounts' as Tab },
    { id: 'post', label: 'Share your first post', done: posts > 0, go: null },
  ];
  const badgeTab = (
    <>
      <GlassCard strong radius={22} padding={16}>
        <Text style={styles.cardTitle}>Get your badge</Text>
        <Text style={styles.sectionSub}>
          {steps.filter((s) => s.done).length} of {steps.length} done
        </Text>
        <ProgressBar value={steps.filter((s) => s.done).length / steps.length} />
      </GlassCard>
      <View style={styles.list}>
        {steps.map((s) => (
          <View key={s.id} style={styles.stepRow}>
            <View style={[styles.stepDot, s.done && styles.stepDotDone]}>{s.done ? <CheckIcon size={11} /> : null}</View>
            <Text style={[styles.stepText, s.done && styles.stepTextDone]}>{s.label}</Text>
            {!s.done && s.go ? (
              <Pressable onPress={() => setTab(s.go!)} hitSlop={8} style={pointer}>
                <Text style={styles.link}>Do it</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
    </>
  );

  const settingsTab = (
    <>
      <Text style={[styles.section, { marginTop: 0 }]}>Notifications</Text>
      <GlassCard strong radius={22} padding={0}>
        <CheckInReminderRow />
        {productEmails !== null && !workingAs ? <SettingRow title="Product emails" body="Tips and updates from PostStreak. Account and payment emails always come through" value={productEmails} onChange={changeProductEmails} /> : null}
      </GlassCard>

      <Text style={styles.section}>Appearance</Text>
      <GlassCard strong radius={22} padding={0}>
        <AppearanceRow />
      </GlassCard>

      {Platform.OS !== 'web' ? (
        <>
          <Text style={styles.section}>Feel</Text>
          <GlassCard strong radius={22} padding={0}>
            <SettingRow title="Vibration" body="Small taps when you press things" value={settings.vibration} onChange={(v) => setPrefs({ ...settings, vibration: v })} />
          </GlassCard>
        </>
      ) : null}

      <Text style={styles.section}>Privacy</Text>
      <GlassCard strong radius={22} padding={0}>
        <SettingRow
          title="AI features"
          body="Send the content you choose to our AI partners to write, voice and edit"
          value={aiConsent.ai === 'granted'}
          onChange={(v) => setAIConsent(v)}
        />
        <View style={styles.setLine} />
        <SettingRow
          title="Learn from my posts"
          body="Jarvis studies your posts to sound more like you. Switch it off and it forgets what it learned from them"
          value={learn}
          onChange={(v) => saveCreatorBrain({ learn: v })}
        />
        <View style={styles.setLine} />
        <JarvisMemory />
        <View style={styles.setLine} />
        <SettingRow
          title="Usage analytics"
          body="Help us improve PostStreak by measuring which screens get used. Off until you allow it."
          value={consent.state === 'granted'}
          onChange={(v) => void consentStore.set(v ? 'granted' : 'denied')}
        />
        {/* The recordings on this phone are the owner's own voice */}
        {workingAs ? null : <DeleteVoiceRow />}
      </GlassCard>

      {/* v1 is free-only: there is no plan to show unless the creator is a Pro member */}
      {(isPro || PLANS_PAGE) && (
      <>
      <Text style={styles.section}>Your plan</Text>
      <GlassCard strong radius={22} padding={14}>
        <View style={styles.planRow}>
          <View style={[styles.planDot, isPro ? styles.planDotPro : null]}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path d="M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6L12 16.4 6.6 19.4l1.2-6L3.3 9.3l6.1-.7L12 3z" fill={isPro ? goldTokens.dark : ds.purple} />
            </Svg>
          </View>
          <View style={styles.flex}>
            <Text style={styles.setTitle}>{planName}</Text>
            <Text style={styles.setBody}>{isPro ? 'More AI every week' : 'Everything you need to start posting'}</Text>
          </View>
        </View>
      </GlassCard>
      </>
      )}
      {accountActions.onOpenBilling && !workingAs ? (
        <GlassCard strong radius={22} padding={0} style={{ marginTop: 12 }}>
          <LinkRow title="Billing" body="Change or cancel your plan, update your card, see bills" testID="billing" onPress={() => { tick(); accountActions.onOpenBilling?.(); }} />
        </GlassCard>
      ) : null}

      {!workingAs && (accountActions.onOpenPlans || storePlan) ? (
        <>
          <Text style={styles.section}>Plans</Text>
          <GlassCard strong radius={22} padding={0}>
            {accountActions.onOpenPlans ? (
              <LinkRow
                title={PAYMENTS_TEST ? 'Plans (test mode)' : 'See plans'}
                body={PAYMENTS_TEST ? 'Creator, Autopilot and Studio with simulated purchases' : 'Creator, Autopilot and Studio'}
                testID="open-plans"
                onPress={() => { tick(); onClose(); accountActions.onOpenPlans?.(); }}
              />
            ) : null}
            {accountActions.onOpenPlans && storePlan ? <View style={styles.setLine} /> : null}
            {storePlan
              ? storesToManage(Platform.OS).map((store) => (
                  <LinkRow key={store} title="Manage subscription" body={`Change or cancel it in ${STORE_NAMES[store]}`} testID="manage-subscription" onPress={() => { tick(); void openManageSubscription(store); }} />
                ))
              : null}
          </GlassCard>
        </>
      ) : null}

      <Text style={styles.section}>Legal</Text>
      <GlassCard strong radius={22} padding={0}>
        <LinkRow title="Privacy Policy" testID="legal-privacy" onPress={() => { tick(); void openLegalPage('privacy'); }} />
        <View style={styles.setLine} />
        <LinkRow title="Terms of Service" testID="legal-terms" onPress={() => { tick(); void openLegalPage('terms'); }} />
      </GlassCard>

      {onLogout ? (
        <Pressable onPress={signOut} accessibilityRole="button" style={({ pressed }) => [styles.signOut, confirmOut && styles.signOutConfirm, pointer, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Animated.View key={confirmOut ? 'c' : 'n'} entering={FadeIn.duration(180)} style={styles.signOutInner}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l-5-5 5-5M5 12h11" stroke={confirmOut ? '#FFFFFF' : '#B91C1C'} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <Text style={[styles.signOutText, confirmOut && { color: '#FFFFFF' }]}>{confirmOut ? 'Tap again to sign out' : 'Sign out'}</Text>
          </Animated.View>
        </Pressable>
      ) : null}

      {onDeleteAccount && workingAs ? <Text style={[styles.setBody, { marginTop: 14 }]}>Switch back to your own profile to delete your account.</Text> : null}
      {onDeleteAccount && !workingAs ? (
        deleting === 'idle' ? (
          <>
            <Text style={styles.section}>Account</Text>
            <GlassCard strong radius={22} padding={0}>
              <LinkRow title="Delete account" body="Permanently remove your account and data" danger testID="delete-account" onPress={() => { tick(); setDeleting('confirm'); accountActions.refreshPlan?.(); }} />
            </GlassCard>
          </>
        ) : (
          <GlassCard radius={20} padding={16} style={styles.deleteCard}>
            <Text style={styles.setTitle}>Delete your account?</Text>
            <Text style={styles.setBody}>This permanently deletes your PostStreak account and sign-in, with your posts, connected accounts, media, drafts, streaks and settings{hasCreators ? ', and every creator you added with everything of theirs' : ''}. It cannot be undone. Type DELETE to confirm.</Text>
            {storePlan ? (
              <View style={styles.deleteSub}>
                <Text style={styles.setTitle}>Deleting your account does not cancel your subscription</Text>
                <Text style={styles.setBody}>You will keep being charged until you cancel it where you bought it, in the App Store or Google Play.</Text>
                {storesToManage(Platform.OS).map((store) => (
                  <Pressable key={store} onPress={() => { tick(); void openManageSubscription(store); }} accessibilityRole="link" accessibilityLabel={`Manage in ${store === 'ios' ? 'the ' : ''}${STORE_NAMES[store]}`} style={[styles.deleteSubLink, pointer]}>
                    <Text style={styles.deleteSubText}>{`Manage in ${store === 'ios' ? 'the ' : ''}${STORE_NAMES[store]}`}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ marginTop: 10 }}>
              <Input value={deleteTyped} onChangeText={setDeleteTyped} placeholder="DELETE" autoCapitalize="none" label="Type DELETE to confirm" />
            </View>
            {deleteError ? <Text style={styles.deleteError}>{deleteError}</Text> : null}
            <View style={styles.deleteRow}>
              <Pressable onPress={() => { setDeleting('idle'); setDeleteTyped(''); setDeleteError(null); }} accessibilityRole="button" disabled={deleting === 'busy'} style={[styles.deleteCancel, pointer]}>
                <Text style={styles.deleteCancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={submitDelete} accessibilityRole="button" accessibilityLabel="Delete forever" testID="delete-account-confirm" disabled={deleting === 'busy' || !isDeleteConfirmed(deleteTyped)} style={[styles.deleteConfirm, (deleting === 'busy' || !isDeleteConfirmed(deleteTyped)) && { opacity: 0.45 }, pointer]}>
                <Text style={styles.deleteConfirmText}>{deleting === 'busy' ? 'Deleting…' : 'Delete forever'}</Text>
              </Pressable>
            </View>
          </GlassCard>
        )
      ) : null}
    </>
  );

  const body = tab === 'profile' ? profileTab : tab === 'accounts' ? accountsTab : tab === 'badge' ? badgeTab : settingsTab;

  return (
    <GlassSheet
      visible={visible}
      onClose={onClose}
      title={workingAs ? `${workingAs.name}’s profile` : 'Your profile'}
      fill
      badge={
        isPro || PLANS_PAGE ? (
          <View style={[styles.plan, isPro && styles.planPro]}>
            <Text style={[styles.planText, isPro && styles.planTextPro]}>{planName.toUpperCase()}</Text>
          </View>
        ) : undefined
      }
      overlay={<AppToast message={toast} bottom={86} />}
      footer={<AppButton title={dirty ? 'Save changes' : 'Done'} size="lg" onPress={save} />}
    >
      <View style={styles.tabsWrap}>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </View>
      <ScrollView key={tab} style={styles.flex} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Animated.View entering={FadeInUp.duration(240).easing(Easing.out(Easing.cubic))}>
          {body}
        </Animated.View>
      </ScrollView>
    </GlassSheet>
  );
};

function ProgressBar({ value }: { value: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(value, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [value, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.trackFill, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  plan: { paddingHorizontal: 8, height: 22, borderRadius: 999, justifyContent: 'center', backgroundColor: ds.lavender },
  planPro: { backgroundColor: goldTokens.light, borderWidth: 1, borderColor: goldTokens.border },
  planText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, color: ds.purple },
  planTextPro: { color: goldTokens.dark },

  tabsWrap: { paddingHorizontal: 20, paddingTop: 8 },
  tabs: { flexDirection: 'row', padding: 4, height: 44, borderRadius: 999, backgroundColor: 'rgba(255, 255, 255, 0.7)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.95)' },
  tabPill: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 999, backgroundColor: ds.purple },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  tabText: { fontSize: 13, fontWeight: '800', color: ds.text2 },
  tabTextOn: { color: '#FFFFFF' },

  body: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24 },

  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroAvatarWrap: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  heroGlow: { position: 'absolute', width: 84, height: 84, borderRadius: 42 },
  heroRing: { width: 80, height: 80, borderRadius: 40, borderWidth: 2.5, padding: 3, backgroundColor: '#FFFFFF' },
  heroImg: { width: '100%', height: '100%', borderRadius: 40 },
  heroEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: ds.lavenderSoft },
  heroName: { fontSize: 20, fontWeight: '800', color: ds.ink, letterSpacing: -0.4 },
  heroHandle: { fontSize: 14, fontWeight: '700', color: ds.purple, marginTop: 1 },
  heroNiche: { fontSize: 12.5, fontWeight: '600', color: ds.text3, marginTop: 4, lineHeight: 17 },
  heroNote: { fontSize: 12.5, fontWeight: '600', color: ds.text3, textAlign: 'center', marginTop: 10 },
  stats: { flexDirection: 'row', alignItems: 'center', marginTop: 16, paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(245, 243, 255, 0.9)' },
  stat: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '800', color: ds.ink },
  statLabel: { fontSize: 11.5, fontWeight: '700', color: ds.text3, marginTop: 1 },
  statLine: { width: 1, height: 24, backgroundColor: ds.lavender },

  section: { fontSize: 15, fontWeight: '800', color: ds.ink, marginTop: 20, marginBottom: 8 },
  teach: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: 8 },
  teachText: { fontSize: 14, fontWeight: '700', color: ds.purple },
  sectionSub: { fontSize: 12.5, fontWeight: '600', color: ds.text3, marginTop: -4, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: ds.ink, marginBottom: 6 },

  avatars: { gap: 12, paddingRight: 8 },
  avItem: { alignItems: 'center', width: 60 },
  avCircle: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: 'transparent', padding: 2 },
  avUpload: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.8)', borderColor: ds.lavender, borderStyle: 'dashed' },
  avSelected: { borderColor: ds.purple, borderStyle: 'solid' },
  avImg: { width: '100%', height: '100%', borderRadius: 26 },
  avCheck: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: ds.purple, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  avName: { fontSize: 11.5, fontWeight: '700', color: ds.text3, marginTop: 4 },
  avNameOn: { color: ds.purple, fontWeight: '800' },

  field: { marginTop: 14 },
  fieldHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '800', color: ds.text2 },
  fieldHint: { fontSize: 12, fontWeight: '700', color: ds.text3 },
  inputBox: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 16, backgroundColor: 'rgba(255, 255, 255, 0.85)', borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.95)' },
  inputBoxFocus: { borderColor: ds.purple },
  input: { fontSize: 15.5, fontWeight: '600', color: ds.ink, paddingVertical: 10, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  bioInput: { paddingVertical: 10 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 13, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.8)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.95)' },
  chipOn: { backgroundColor: ds.purple },
  chipText: { fontSize: 13, fontWeight: '700', color: ds.text2 },
  chipTextOn: { color: '#FFFFFF', fontWeight: '800' },

  logoRow: { flexDirection: 'row', gap: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: ds.lavender, marginTop: 12, overflow: 'hidden' },
  trackFill: { height: 6, borderRadius: 3, backgroundColor: ds.greenFill },
  summary: { fontSize: 13, fontWeight: '700', color: ds.text2, marginTop: 8 },
  list: { gap: 10, marginTop: 14 },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 16, padding: 12, borderRadius: 16, backgroundColor: 'rgba(245, 243, 255, 0.9)' },
  privacyText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: ds.text2 },

  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255, 255, 255, 0.8)' },
  stepDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: ds.lavender, alignItems: 'center', justifyContent: 'center' },
  stepDotDone: { backgroundColor: ds.greenFill, borderColor: ds.greenFill },
  stepText: { flex: 1, fontSize: 14, fontWeight: '700', color: ds.ink },
  stepTextDone: { color: ds.text3 },
  link: { fontSize: 13.5, fontWeight: '800', color: ds.purple },

  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  delBtn: { paddingHorizontal: 14, height: 34, justifyContent: 'center', borderRadius: 999, borderWidth: 1.5, borderColor: ds.line },
  delBtnSure: { backgroundColor: '#E5484D', borderColor: '#E5484D' },
  delText: { fontSize: 13, fontWeight: '800', color: '#C0392B' },
  delTextSure: { color: '#FFFFFF' },
  remTimes: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 14, marginTop: -4 },
  remChip: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: ds.line },
  remChipOn: { borderColor: ds.purple, backgroundColor: 'rgba(237, 233, 254, 0.9)' },
  remChipText: { fontSize: 13, fontWeight: '700', color: ds.text2 },
  remChipTextOn: { color: ds.purple },
  setLine: { height: 1, marginHorizontal: 14, backgroundColor: 'rgba(23, 20, 32, 0.06)' },
  setTitle: { fontSize: 15, fontWeight: '800', color: ds.ink },
  setBody: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: ds.text3, marginTop: 2 },
  switch: { width: 46, height: 26, borderRadius: 13, backgroundColor: '#DDD8CE', overflow: 'hidden', justifyContent: 'center' },
  switchOn: { backgroundColor: ds.purple },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },

  planRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  planDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: ds.lavender },
  planDotPro: { backgroundColor: goldTokens.light },

  signOut: { marginTop: 20, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(254, 242, 242, 0.9)', borderWidth: 1, borderColor: '#FECACA' },
  signOutConfirm: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  signOutInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deleteCard: { marginTop: 14 },
  deleteSub: { marginTop: 12 },
  deleteSubLink: { alignSelf: 'flex-start', paddingVertical: 12 },
  deleteSubText: { fontSize: 14.5, fontWeight: '800', color: ds.purple },
  deleteError: { marginTop: 8, fontSize: 12.5, fontWeight: '700', color: '#B91C1C' },
  deleteRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  deleteCancel: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: ds.line },
  deleteCancelText: { fontSize: 14.5, fontWeight: '800', color: ds.ink },
  deleteConfirm: { flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DC2626' },
  deleteConfirmText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
  signOutText: { fontSize: 15, fontWeight: '800', color: '#B91C1C' },
});
