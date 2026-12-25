import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Keyboard, TextInput } from 'react-native';

import SupportScreen from '../settings/support';
import { Button } from '@/components/ui/Button';
import { t } from '@/i18n';
import { supportApi } from '@/lib/support-api';

const mockDismissTo = jest.fn();
const mockRouter = { dismissTo: mockDismissTo, push: jest.fn() };
const mockGetAccessToken = async () => 'token';
const mockUser = { id: 'viewer' };
jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: jest.requireActual('react-native').View }));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, loading: false, getAccessToken: mockGetAccessToken }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/hooks/useSupportUpdates', () => ({ useSupportUpdates: () => ({ hasUpdates: false, refresh: jest.fn() }) }));
jest.mock('@/lib/support-api', () => ({
  supportApi: { capabilities: jest.fn(), list: jest.fn(), get: jest.fn(), submit: jest.fn() },
}));

type Node = { props: Record<string, unknown> };
let view: { root: { findAllByType: (type: unknown) => Node[] }; unmount: () => void };
const button = (label: string) =>
  view.root.findAllByType(Button).find(({ props }) => props.accessibilityLabel === label);
const press = async (label: string) => act(async () => { (button(label)!.props.onPress as () => void)(); });

const keyboard = new Map<string, () => void>();
beforeEach(async () => {
  jest.clearAllMocks();
  keyboard.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: () => void) => {
    keyboard.set(event, listener);
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  jest.mocked(supportApi.capabilities).mockResolvedValue({ available: true, operator: false });
  jest.mocked(supportApi.list).mockResolvedValue({ conversations: [], nextCursor: null });
  await act(async () => { view = TestRenderer.create(<SupportScreen />) as unknown as typeof view; });
});
afterEach(async () => {
  await act(async () => view.unmount());
  jest.restoreAllMocks();
});

it('goes home from the shared Back button after opening history, without sending the draft', async () => {
  await act(async () => {
    (view.root.findAllByType(TextInput)[0].props.onChangeText as (value: string) => void)('Draft');
  });
  await press(t('support.history'));
  await press(t('settings.back'));
  expect(mockDismissTo).toHaveBeenCalledWith('/home');
  expect(supportApi.submit).not.toHaveBeenCalled();
});

it('gives the room of the Back button to the chat while the keyboard is up', async () => {
  await act(async () => keyboard.get('keyboardWillShow')!());
  expect(button(t('settings.back'))).toBeUndefined();
  await act(async () => keyboard.get('keyboardWillHide')!());
  expect(button(t('settings.back'))).toBeDefined();
});
