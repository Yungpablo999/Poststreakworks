// Phone storage in tests: the official in-memory stand-in for AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// AI consent: the tests act as a creator who already said yes (src/config/consent.ts asks for real)
jest.mock('../../config/consent', () => ({
  ...jest.requireActual('../../config/consent'),
  requireAIConsent: () => Promise.resolve(true),
  withAIConsent: (action) => action(),
}));
