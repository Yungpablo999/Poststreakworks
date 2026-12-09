import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { isAppleSignInAvailable } from '../../auth/apple';
import { dsRadius } from '../../theme/colors';

/** True once the device is known to offer Sign in with Apple. Always false on Android and the web. */
export function useAppleSignInAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    void isAppleSignInAvailable().then((ok) => {
      if (alive) setAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  return available;
}

// Apple's own "Continue with Apple" button (drawn and translated by iOS, so it meets
// Apple's design rules). Renders nothing where Sign in with Apple is not available.
export function AppleSignInButton({ onPress }: { onPress: () => void }) {
  const available = useAppleSignInAvailable();
  if (!available) return null;
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={dsRadius.md}
      style={styles.button}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  // The same size as the Google button's face (SocialButton)
  button: { width: '100%', height: 50 },
});
