// App Review: a signed-in creator must reach Delete account from the app itself (guideline
// 5.1.1(v)) and find the privacy policy and terms. On iPhone the way in is Home's avatar, which
// opens the profile sheet DashboardScreen renders itself; App.tsx gives every sheet the account
// actions through AccountActionsContext.
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('../compliance/legal', () => ({ ...jest.requireActual('../compliance/legal'), openLegalPage: jest.fn(async () => undefined) }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

jest.mock('../compliance/subscriptions', () => ({ ...jest.requireActual('../compliance/subscriptions'), openManageSubscription: jest.fn(async () => undefined) }));

const { AccountActionsContext } = require('../components/accountActions');
const { UserProfileModal } = require('../components/UserProfileModal');
const { openLegalPage } = require('../compliance/legal') as { openLegalPage: jest.Mock };

const { openManageSubscription } = require('../compliance/subscriptions') as { openManageSubscription: jest.Mock };

type Actions = { onLogout?: () => void; refreshPlan?: () => void; onDeleteAccount?: (typed: string) => Promise<string | null> };
const withActions = (actions: Actions, child: React.ReactElement) =>
  React.createElement(AccountActionsContext.Provider, { value: actions }, child);

const sheet = (actions: Actions, props: Record<string, unknown> = {}) =>
  withActions(actions, React.createElement(UserProfileModal, { visible: true, onClose: () => {}, initialProfile: FREE_CREATOR, initialSubTab: 'settings', ...props }));

const byTestId = (r: ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const byLabel = (r: ReactTestRenderer, label: string | RegExp) =>
  r.root.findAll((n) => typeof n.props.onPress === 'function' && (typeof label === 'string' ? n.props.accessibilityLabel === label : label.test(String(n.props.accessibilityLabel ?? ''))))[0];
const tabNamed = (r: ReactTestRenderer, name: string) =>
  r.root.findAll(
    (n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function' && n.findAll((t) => t.props.children === name).length > 0,
  )[0];

const press = async (node: { props: { onPress?: () => void } } | undefined) => {
  if (!node) throw new Error('nothing to press');
  await act(async () => {
    node.props.onPress?.();
  });
};
const type = async (r: ReactTestRenderer, text: string) => {
  const input = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && n.props.placeholder === 'DELETE')[0];
  await act(async () => input.props.onChangeText(text));
};

beforeEach(() => openLegalPage.mockClear());

describe('Home avatar → profile sheet on iPhone', () => {
  it('reaches Delete account in two taps (avatar, Settings)', async () => {
    const onDeleteAccount = jest.fn(async () => null);
    const { DashboardScreen } = require('../screens/DashboardScreen');
    const r = await mount(withActions({ onLogout: () => {}, onDeleteAccount }, React.createElement(DashboardScreen, { tier: 'free', userPersona: 'new', userProfile: FREE_CREATOR })));
    await press(byLabel(r, 'Your profile and settings'));
    await press(tabNamed(r, 'Settings'));
    const text = visibleText(r);
    expect(text).toContain('Delete account');
    expect(text).toContain('Privacy Policy');
    expect(text).toContain('Terms of Service');
    expect(byTestId(r, 'delete-account')).toBeDefined();
    act(() => r.unmount());
  });
});

describe('Settings: legal rows', () => {
  it('Privacy Policy and Terms of Service open the real pages', async () => {
    const r = await mount(sheet({}));
    await press(byTestId(r, 'legal-privacy'));
    await press(byTestId(r, 'legal-terms'));
    expect(openLegalPage.mock.calls).toEqual([['privacy'], ['terms']]);
    act(() => r.unmount());
  });
});

describe('Settings: notifications', () => {
  it('has no switches that do nothing (posting reminder, best time, weekly recap)', async () => {
    const r = await mount(sheet({}));
    const text = visibleText(r);
    expect(text).not.toMatch(/Posting reminder|Best time to post|When most of your audience is online|Weekly recap/);
    // The real rows are still there
    expect(text).toContain('Usage analytics');
    expect(text).toContain('Privacy Policy');
    act(() => r.unmount());
  });
});

describe('Settings: Delete account', () => {
  it('asks first, says it is permanent and what goes, and only then deletes', async () => {
    const onDeleteAccount = jest.fn(async () => null);
    const onClose = jest.fn();
    const r = await mount(sheet({ onDeleteAccount }, { onClose }));
    await press(byTestId(r, 'delete-account'));
    const text = visibleText(r);
    expect(text).toMatch(/permanently deletes your PostStreak account/);
    expect(text).toMatch(/cannot be undone/);
    expect(onDeleteAccount).not.toHaveBeenCalled();

    await press(byTestId(r, 'delete-account-confirm')); // nothing typed yet
    expect(onDeleteAccount).not.toHaveBeenCalled();

    await type(r, 'delete');
    await press(byTestId(r, 'delete-account-confirm'));
    expect(onDeleteAccount).toHaveBeenCalledWith('delete');
    expect(onClose).toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('a double tap sends one delete and shows Deleting… meanwhile', async () => {
    let finish: (v: string | null) => void = () => {};
    const onDeleteAccount = jest.fn(() => new Promise<string | null>((done) => { finish = done; }));
    const r = await mount(sheet({ onDeleteAccount }));
    await press(byTestId(r, 'delete-account'));
    await type(r, 'DELETE');
    const confirm = byTestId(r, 'delete-account-confirm');
    await act(async () => {
      confirm.props.onPress();
      confirm.props.onPress(); // same render: the state has not caught up yet
    });
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
    expect(visibleText(r)).toContain('Deleting…');
    await act(async () => finish(null));
    act(() => r.unmount());
  });

  it('shows the error and stays open when it fails', async () => {
    const onDeleteAccount = jest.fn(async () => 'Too many requests. Try again soon.');
    const onClose = jest.fn();
    const r = await mount(sheet({ onDeleteAccount }, { onClose }));
    await press(byTestId(r, 'delete-account'));
    await type(r, 'DELETE');
    await press(byTestId(r, 'delete-account-confirm'));
    expect(visibleText(r)).toContain('Too many requests. Try again soon.');
    expect(onClose).not.toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('is hidden when there is no way to delete (signed out)', async () => {
    const r = await mount(sheet({}));
    expect(visibleText(r)).not.toContain('Delete account');
    act(() => r.unmount());
  });
});

describe('Settings: Delete account with a store subscription', () => {
  const SUBSCRIBER = { ...FREE_CREATOR, tier: 'pro', paidTier: 'autopilot', storePlan: true };

  it('says plainly that deleting does not cancel it, and links to the store', async () => {
    const refreshPlan = jest.fn();
    const r = await mount(sheet({ onDeleteAccount: async () => null, refreshPlan }, { initialProfile: SUBSCRIBER }));
    await press(byTestId(r, 'delete-account'));
    expect(refreshPlan).toHaveBeenCalled(); // looks again, in case the plan changed since the app opened
    const text = visibleText(r);
    expect(text).toMatch(/does not cancel your subscription/);
    expect(text).toMatch(/keep being charged until you cancel it/);
    await press(byLabel(r, 'Manage in the App Store'));
    expect(openManageSubscription).toHaveBeenCalledWith('ios');
    act(() => r.unmount());
  });
  it('does not stand in the way of deleting', async () => {
    const onDeleteAccount = jest.fn(async () => null);
    const r = await mount(sheet({ onDeleteAccount }, { initialProfile: SUBSCRIBER }));
    await press(byTestId(r, 'delete-account'));
    await type(r, 'DELETE');
    await press(byTestId(r, 'delete-account-confirm'));
    expect(onDeleteAccount).toHaveBeenCalledWith('DELETE');
    act(() => r.unmount());
  });
  it('says nothing of the kind to a creator without one', async () => {
    const r = await mount(sheet({ onDeleteAccount: async () => null }, { initialProfile: { ...FREE_CREATOR, tier: 'pro' } }));
    await press(byTestId(r, 'delete-account'));
    expect(visibleText(r)).not.toMatch(/subscription/);
    act(() => r.unmount());
  });
});

describe('Settings: Your plan', () => {
  it('shows a paid plan by its name, with the store’s page to manage it', async () => {
    const r = await mount(sheet({}, { initialProfile: { ...FREE_CREATOR, tier: 'pro', paidTier: 'autopilot', storePlan: true } }));
    const text = visibleText(r);
    expect(text).toContain('Autopilot');
    expect(text).toContain('AUTOPILOT');
    expect(text).not.toMatch(/Unlimited|Voice Studio/);
    expect(byTestId(r, 'manage-subscription')).toBeDefined();
    act(() => r.unmount());
  });
  it('shows a free creator no plan, price or subscription while payments are off', async () => {
    const r = await mount(sheet({}));
    expect(visibleText(r)).not.toMatch(/Your plan|Plans|subscription/);
    act(() => r.unmount());
  });
});
