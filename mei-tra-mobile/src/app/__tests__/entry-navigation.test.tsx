import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import DocsScreen from '../settings/docs';
import SignInScreen from '../sign-in';
import UpgradeAccountScreen from '../upgrade-account';
import { SettingsScaffold } from '@/components/settings/SettingsScaffold';

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockRedirect = jest.fn();
let mockCanGoBack = true;
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
  useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack }),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'member', isAnonymous: false }, loading: false }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/components/auth/AppleSignInButton', () => ({ AppleSignInButton: () => null }));
jest.mock('@/components/settings/SettingsScaffold', () => ({
  SettingsScaffold: () => null,
  SettingsCard: () => null,
}));

type View = { root: { findByType: (type: unknown) => { props: { onBack: () => void } } }; unmount: () => void };
let view: View;
const render = async (element: React.ReactElement) => {
  await act(async () => { view = TestRenderer.create(element) as unknown as View; });
};

beforeEach(() => jest.clearAllMocks());
afterEach(async () => { await act(async () => view.unmount()); });

it.each([['sign-in', SignInScreen], ['upgrade-account', UpgradeAccountScreen]] as const)(
  'sends a signed-in player from %s to the home screen', async (_name, Screen) => {
    await render(<Screen />);
    expect(mockRedirect).toHaveBeenCalledWith('/home');
  },
);

it('goes back from the rules to the screen that opened them', async () => {
  mockCanGoBack = true;
  await render(<DocsScreen />);
  view.root.findByType(SettingsScaffold).props.onBack();
  expect(mockBack).toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

it('falls back to the rules menu when the rules were opened directly', async () => {
  mockCanGoBack = false;
  await render(<DocsScreen />);
  view.root.findByType(SettingsScaffold).props.onBack();
  expect(mockReplace).toHaveBeenCalledWith('/rules');
});
