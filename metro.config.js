// Sentry's version of Expo's default Metro config: it tags each bundle so
// crash reports can be matched to readable source code.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

module.exports = config;
