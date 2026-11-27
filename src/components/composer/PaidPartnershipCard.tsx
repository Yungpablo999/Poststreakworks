import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Text } from '../ui/AppText';
import { GlassCard } from '../glass/GlassCard';
import { PurpleGoldSwitch } from '../PurpleGoldSwitch';
import { ds } from '../../theme/colors';
import { TIKTOK_PUBLIC_POSTING } from '../../config/features';

/**
 * Paid partnership: creators must say when a post promotes a brand (FTC in the
 * US, ASA/CMA in the UK, EU rules), and TikTok, Instagram and YouTube each have
 * their own label for it. PostStreak sends this choice with the post so each
 * platform shows its label.
 * TODO (Hizy): send it to each platform: TikTok brand_organic_toggle /
 * brand_content_toggle, Instagram's paid partnership label, YouTube's
 * "includes paid promotion".
 */
export type Disclosure = { on: boolean; yourBrand: boolean; brandPartner: boolean };
export const NO_DISCLOSURE: Disclosure = { on: false, yourBrand: false, brandPartner: false };

/** Switched on but nothing picked yet: the post can't go out like this */
export const disclosureIncomplete = (d: Disclosure) => d.on && !d.yourBrand && !d.brandPartner;

function Option({ title, body, selected, onPress }: { title: string; body: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.option, selected && styles.optionOn]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={title}
    >
      <View style={[styles.box, selected && styles.boxOn]}>
        {selected && (
          <Svg width={11} height={11} viewBox="0 0 12 12" fill="none">
            <Path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
          </Svg>
        )}
      </View>
      <View style={styles.optionText}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionBody}>{body}</Text>
      </View>
    </Pressable>
  );
}

export function PaidPartnershipCard({
  value,
  onChange,
  platforms,
}: {
  value: Disclosure;
  onChange: (next: Disclosure) => void;
  platforms: string[];
}) {
  const tiktok = platforms.includes('tiktok');
  const label = value.brandPartner ? 'Paid partnership' : value.yourBrand ? 'Promotional content' : null;

  return (
    <GlassCard strong radius={22} padding={16}>
      <View style={styles.headRow}>
        <View style={styles.headText}>
          <Text style={styles.title}>Promoting a brand?</Text>
          <Text style={styles.body}>Turn on if this post promotes a brand, product or service, including your own.</Text>
        </View>
        <PurpleGoldSwitch
          value={value.on}
          onValueChange={(on) => onChange(on ? { ...value, on } : NO_DISCLOSURE)}
        />
      </View>

      {value.on && (
        <Animated.View entering={FadeIn.duration(220)} style={styles.options}>
          <Option
            title="Your own brand"
            body="You're promoting yourself or your own business."
            selected={value.yourBrand}
            onPress={() => onChange({ ...value, yourBrand: !value.yourBrand })}
          />
          <Option
            title="A brand partner"
            body="A brand paid you, sent you something free, or you have a deal with them."
            selected={value.brandPartner}
            onPress={() => onChange({ ...value, brandPartner: !value.brandPartner })}
          />

          {label ? (
            <Text style={styles.result}>
              Your post will be labelled <Text style={styles.resultStrong}>“{label}”</Text>.
            </Text>
          ) : (
            <Text style={styles.hint}>Pick at least one so we can label your post.</Text>
          )}

          {tiktok && value.brandPartner && (
            <Text style={styles.small}>
              {TIKTOK_PUBLIC_POSTING
                ? 'TikTok doesn’t allow branded posts to be private. '
                : 'TikTok doesn’t allow branded posts to be private, so TikTok will post this once it approves PostStreak. '}
              By posting, you agree to TikTok’s Branded Content Policy.
            </Text>
          )}
        </Animated.View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1 },
  title: { fontSize: 15, fontWeight: '800', color: ds.ink },
  body: { fontSize: 12.5, lineHeight: 18, color: ds.text2, marginTop: 3 },
  options: { marginTop: 14, gap: 10 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: ds.line,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  optionOn: { borderColor: ds.purple, backgroundColor: 'rgba(237, 233, 254, 0.7)' },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: ds.text3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  boxOn: { backgroundColor: ds.purple, borderColor: ds.purple },
  optionText: { flex: 1 },
  optionTitle: { fontSize: 14, fontWeight: '800', color: ds.ink },
  optionBody: { fontSize: 12.5, lineHeight: 17, color: ds.text2, marginTop: 2 },
  result: { fontSize: 13, lineHeight: 18, color: ds.text2, marginTop: 2 },
  resultStrong: { fontWeight: '800', color: ds.purple },
  hint: { fontSize: 12.5, fontWeight: '600', color: ds.purple, marginTop: 2 },
  small: { fontSize: 12, lineHeight: 17, color: ds.text3 },
});
