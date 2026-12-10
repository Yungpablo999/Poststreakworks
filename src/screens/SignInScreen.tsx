import React, { useState } from 'react';
import { MascotSays } from '../components/mascot/MascotSays';
import { useWebFrame, useWideFrame } from '../components/web/WebAuthHeader';
import { StyleSheet, View, ScrollView, Pressable, Platform, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import Svg, { Path } from 'react-native-svg';
import { Text, TextInput } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { FitLines } from '../components/ui/FitLines';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { SocialButton, type SocialProvider } from '../components/auth/SocialButton';
import { AppleSignInButton } from '../components/auth/AppleSignInButton';
import { openLegalPage } from '../compliance/legal';
import { ds } from '../theme/colors';
import { getReviewEmail, isReviewEmail } from '../auth/reviewLogin';

// Sign in: one-tap Apple (iOS only) / Google first (same as sign-up), or an email code.
// The email path goes to the Verify screen (without the sign-up progress card).
// App Review: the one email named by EXPO_PUBLIC_REVIEW_EMAIL gets a password field instead of a
// code (src/auth/reviewLogin.ts); every other email keeps the code path.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SignInScreenProps {
  /** Leave out to hide the back button (the web app's first screens) */
  onBack?: () => void;
  onCreateAccount: () => void;
  onSubmit?: (email: string) => void;
  /** One-tap sign-in: runs the provider's sign-in (src/auth/apple.ts, src/auth/google.ts). */
  onSocialSignIn?: (provider: SocialProvider) => void;
  /** App Review account only: signs in with a password. Resolves an error message, or null on success. */
  onPasswordSubmit?: (email: string, password: string) => Promise<string | null>;
  /** The review account's email; defaults to EXPO_PUBLIC_REVIEW_EMAIL (null: feature off) */
  reviewEmail?: string | null;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({ onBack, onCreateAccount, onSubmit, onSocialSignIn, onPasswordSubmit, reviewEmail = getReviewEmail() }) => {
  const webFrame = useWebFrame();
  const wideFrame = useWideFrame();
  const [email, setEmail] = useState('');
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);

  const trimmed = email.trim();
  const valid = EMAIL_RE.test(trimmed);
  const showHint = touched && trimmed.length > 0 && !valid;
  // Only the review account, and only when the app can sign it in
  const passwordMode = Boolean(onPasswordSubmit) && isReviewEmail(trimmed, reviewEmail);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const handlePasswordSignIn = async () => {
    if (!passwordMode || !onPasswordSubmit || signingIn) return;
    if (!password) {
      setPasswordError('Enter your password.');
      return;
    }
    setPasswordError(null);
    setSigningIn(true);
    try {
      const error = await onPasswordSubmit(trimmed, password);
      if (error) {
        setPasswordError(error);
        setPassword('');
      }
    } catch {
      setPasswordError("Couldn't sign in. Try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleSocial = (provider: SocialProvider) => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSocialSignIn?.(provider);
  };

  const handleSendCode = () => {
    if (!valid) {
      setTouched(true);
      return;
    }
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSubmit?.(trimmed);
  };

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Desktop web: the website header above replaces this */}
          {!webFrame && (
            <View style={styles.header}>
              {onBack && (
                <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn}>
                  <BlurView intensity={30} tint="light" style={[StyleSheet.absoluteFill, { borderRadius: 20, overflow: 'hidden' }]} />
                  <View>
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                      <Path d="M15 18l-6-6 6-6" stroke={ds.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  </View>
                </Pressable>
              )}
            </View>
          )}

          <ScrollView contentContainerStyle={[styles.scroll, wideFrame && webStyles.scroll]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* The mascot guides each step and reacts to your choices */}
            <MascotSays text={'Welcome back! Good to see you.'} />

            <Animated.View entering={FadeInUp.delay(140).duration(550)}>
              <FitLines
                lines={['Welcome', <Text key="b" style={styles.titleAccent}>back</Text>]}
                textStyle={styles.title}
                maxFontSize={38}
                accessibilityLabel="Welcome back"
              />
              <Text style={styles.subtitle}>One tap, or a code by email.</Text>
            </Animated.View>

            <Animated.View entering={FadeInUp.delay(280).duration(500)} style={styles.socialStack}>
              <AppleSignInButton onPress={() => handleSocial('apple')} />
              <SocialButton provider="google" onPress={() => handleSocial('google')} />
            </Animated.View>

            <Animated.View entering={FadeIn.delay(400).duration(400)} style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or use your email</Text>
              <View style={styles.dividerLine} />
            </Animated.View>

            <Animated.View entering={FadeInUp.delay(480).duration(500)}>
              <GlassCard strong radius={24} padding={16}>
                <Text style={styles.label}>Email</Text>
                <View style={[styles.inputWrap, focused && styles.inputWrapFocused, showHint && styles.inputWrapHint]}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path d="M4 6h16v12H4z" stroke={focused ? ds.purple : ds.text3} strokeWidth={2} strokeLinejoin="round" />
                    <Path d="M4 7l8 6 8-6" stroke={focused ? ds.purple : ds.text3} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocused(true)}
                    onBlur={() => {
                      setFocused(false);
                      setTouched(true);
                    }}
                    placeholder="you@example.com"
                    placeholderTextColor={ds.text3}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="emailAddress"
                    autoCorrect={false}
                    returnKeyType={passwordMode ? 'next' : 'go'}
                    onSubmitEditing={passwordMode ? undefined : handleSendCode}
                    style={styles.input}
                    accessibilityLabel="Email address"
                  />
                </View>
                {showHint && (
                  <Animated.View entering={FadeIn.duration(200)}>
                    <Text style={styles.hint}>
                      That doesn't look quite right. Try something like you@example.com
                    </Text>
                  </Animated.View>
                )}
                {passwordMode ? (
                  <>
                    <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
                    <View style={[styles.inputWrap, passwordError ? styles.inputWrapHint : null]}>
                      <TextInput
                        value={password}
                        onChangeText={(v: string) => {
                          setPassword(v);
                          if (passwordError) setPasswordError(null);
                        }}
                        placeholder="Password"
                        placeholderTextColor={ds.text3}
                        secureTextEntry
                        autoCapitalize="none"
                        autoComplete="password"
                        textContentType="password"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={() => void handlePasswordSignIn()}
                        style={styles.input}
                        accessibilityLabel="Password"
                        testID="review-password"
                      />
                    </View>
                    {passwordError && (
                      <Text style={styles.hint} accessibilityRole="alert" testID="review-password-error">
                        {passwordError}
                      </Text>
                    )}
                    <View style={styles.sendBtn}>
                      <AppButton
                        title={signingIn ? 'Signing in…' : 'Sign in'}
                        onPress={() => void handlePasswordSignIn()}
                        disabled={signingIn || password.length === 0}
                      />
                    </View>
                  </>
                ) : (
                  <View style={styles.sendBtn}>
                    <AppButton title="Send me a code" onPress={handleSendCode} disabled={!valid} />
                  </View>
                )}
              </GlassCard>
            </Animated.View>

            {/* Desktop web shows this switch in the header, so it isn't repeated */}
            {!webFrame && (
              <Animated.View entering={FadeIn.delay(620).duration(400)} style={styles.switchRow}>
                <Text style={styles.switchText}>New here? </Text>
                <Pressable onPress={onCreateAccount} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.switchLink}>Create an account</Text>
                </Pressable>
              </Animated.View>
            )}

            <Text style={styles.legal}>
              By continuing you agree to our{' '}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void openLegalPage('terms')}>Terms</Text> and{' '}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void openLegalPage('privacy')}>Privacy Policy</Text>.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 6 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32, width: '100%', maxWidth: 520, alignSelf: 'center' },
  mascotWrap: { alignItems: 'center', marginBottom: 12 },
  mascotHalo: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#3F25BF',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
  },
  mascot: { width: 60, height: 60 },
  title: { fontWeight: '800', letterSpacing: -0.6, color: ds.ink },
  titleAccent: { color: ds.purple },
  subtitle: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 10, textAlign: 'center' },
  socialStack: { gap: 12, marginTop: 22 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 18 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(23, 20, 32, 0.15)' },
  dividerText: { fontSize: 12.5, fontWeight: '700', color: ds.text3 },
  label: { fontSize: 13, fontWeight: '800', color: ds.ink, marginBottom: 8 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.5,
    borderColor: ds.line,
  },
  inputWrapFocused: { borderColor: ds.purple, backgroundColor: '#FFFFFF' },
  inputWrapHint: { borderColor: '#A99BFF' },
  // The glass field's purple border shows focus; drop the browser's own outline on web
  input: { flex: 1, fontSize: 16, color: ds.ink, height: '100%', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  hint: { fontSize: 12.5, lineHeight: 17, color: ds.purple, marginTop: 8, fontWeight: '600' },
  sendBtn: { marginTop: 14 },
  passwordLabel: { marginTop: 14 },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 20 },
  switchText: { fontSize: 14, color: ds.text2 },
  switchLink: { fontSize: 14, fontWeight: '800', color: ds.purple },
  legal: { fontSize: 12, lineHeight: 17, color: ds.text3, textAlign: 'center', marginTop: 14 },
  legalLink: { fontWeight: '700', color: ds.text2, textDecorationLine: 'underline' },
});

// Desktop web: the step uses the page like a website (wider, button under the content)
const webStyles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', maxWidth: 460, paddingTop: 40, paddingBottom: 56 },
  cta: { width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 32 },
});
