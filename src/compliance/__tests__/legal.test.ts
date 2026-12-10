const mockOpenBrowser = jest.fn();
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...args: unknown[]) => mockOpenBrowser(...args) }));

import { Linking, Platform } from 'react-native';
import { LEGAL_URLS, openLegalPage } from '../legal';

describe('LEGAL_URLS', () => {
  it('are the live privacy policy and terms on poststreak.app', () => {
    expect(LEGAL_URLS.privacy).toBe('https://poststreak.app/privacy-policy');
    expect(LEGAL_URLS.terms).toBe('https://poststreak.app/terms-of-service');
  });
});

describe('openLegalPage', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockOpenBrowser.mockResolvedValue({ type: 'opened' });
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens the page in an in-app browser on phones', async () => {
    await openLegalPage('privacy');
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://poststreak.app/privacy-policy');
    expect(openURL).not.toHaveBeenCalled();
  });

  it('opens the terms the same way', async () => {
    await openLegalPage('terms');
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://poststreak.app/terms-of-service');
  });

  it('falls back to the system browser if the in-app browser fails', async () => {
    mockOpenBrowser.mockRejectedValue(new Error('no browser'));
    await openLegalPage('terms');
    expect(openURL).toHaveBeenCalledWith('https://poststreak.app/terms-of-service');
  });

  it('opens a new tab on the web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await openLegalPage('privacy');
    expect(openURL).toHaveBeenCalledWith('https://poststreak.app/privacy-policy');
    expect(mockOpenBrowser).not.toHaveBeenCalled();
  });

  it('never throws, even if nothing can open the page', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockOpenBrowser.mockRejectedValue(new Error('no browser'));
    openURL.mockRejectedValue(new Error('no handler'));
    await expect(openLegalPage('privacy')).resolves.toBeUndefined();
  });
});
