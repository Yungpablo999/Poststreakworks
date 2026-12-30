import { Linking } from 'react-native';
import { MANAGE_URLS, openManageSubscription, storesToManage } from '../subscriptions';

describe('managing a store subscription', () => {
  let open: jest.SpyInstance;
  beforeEach(() => { open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true); });
  afterEach(() => open.mockRestore());

  it('opens the store’s own subscriptions page', async () => {
    await openManageSubscription('ios');
    await openManageSubscription('android');
    expect(open.mock.calls).toEqual([[MANAGE_URLS.ios], [MANAGE_URLS.android]]);
    expect(MANAGE_URLS.ios).toBe('https://apps.apple.com/account/subscriptions');
    expect(MANAGE_URLS.android).toBe('https://play.google.com/store/account/subscriptions?package=com.poststreak.app');
  });
  it('never throws when the page can’t open', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    open.mockRejectedValue(new Error('no browser'));
    await expect(openManageSubscription('ios')).resolves.toBeUndefined();
    warn.mockRestore();
  });
  it('offers this phone’s store, and both on the web', () => {
    expect(storesToManage('ios')).toEqual(['ios']);
    expect(storesToManage('android')).toEqual(['android']);
    expect(storesToManage('web')).toEqual(['ios', 'android']);
  });
});
