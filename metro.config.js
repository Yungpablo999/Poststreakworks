// Expo's default Metro config, plus one redirect: every import of 'expo-haptics' resolves to
// src/haptics/index.ts, which only taps when the Settings "Vibration" switch is on. That file
// itself still gets the real module.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const GATE = path.resolve(__dirname, 'src/haptics/index.ts');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'expo-haptics' && path.resolve(context.originModulePath) !== GATE) {
    return { type: 'sourceFile', filePath: GATE };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
