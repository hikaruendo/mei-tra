import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { SupportWidget } from '../SupportWidget';
import { t } from '@/i18n';
let mockUser = { id: 'viewer' };
let mockAvailable = true;
const mockToken = jest.fn();
const mockUpdates = jest.fn();
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, getAccessToken: mockToken }),
}));
jest.mock('@/lib/support-api', () => ({
  supportApi: { updates: (...args: unknown[]) => mockUpdates(...args) },
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/hooks/useSupportAccess', () => ({
  useSupportAccess: () => ({ available: mockAvailable, operator: false }),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => unknown) => {
    const React = jest.requireActual('react');
    React.useEffect(fn, [fn]);
  },
}));
jest.mock('../SupportView', () => ({
  SupportView: ({
    onClose,
    hasUpdates,
    onUpdateSeen,
  }: {
    onClose: () => void;
    hasUpdates?: boolean;
    onUpdateSeen?: () => void;
  }) => {
    const React = jest.requireActual('react');
    const { TextInput, Pressable } = jest.requireActual('react-native');
    const { t } = jest.requireActual('@/i18n');
    const [value, setValue] = React.useState('');
    return (
      <>
        <TextInput value={value} onChangeText={setValue} />
        <Pressable accessibilityLabel={t('settings.back')} onPress={onClose} />
        {hasUpdates && (
          <Pressable accessibilityLabel="open-updated" onPress={onUpdateSeen} />
        )}
      </>
    );
  },
}));
// React-test-renderer v19 types are deliberately isolated, as in nearby mobile tests.
type Renderer = {
  root: {
    findByType: (type: unknown) => { props: Record<string, unknown> };
    findAllByType: (type: unknown) => { props: Record<string, unknown> }[];
    findAllByProps: (
      props: Record<string, unknown>,
    ) => { props: Record<string, unknown> }[];
  };
  update: (node: React.ReactNode) => void;
  unmount: () => void;
};
let view: Renderer;
const press = async (label: string) => {
  const b = view.root.findAllByProps({ accessibilityLabel: label })[0];
  expect(b).toBeDefined();
  await act(async () => {
    (b!.props.onPress as () => void)();
  });
};
beforeEach(() => {
  mockUser = { id: 'viewer' };
  mockAvailable = true;
  mockToken.mockReset().mockResolvedValue('session');
  mockUpdates.mockReset().mockResolvedValue({ count: 0 });
});
afterEach(async () => {
  await act(async () => view?.unmount());
});
it('opens from the lobby and keeps the draft through closing and reopening', async () => {
  await act(async () => {
    view = TestRenderer.create(<SupportWidget />) as unknown as Renderer;
  });
  expect(view.root.findAllByType(TextInput)).toHaveLength(0);
  await press(t('support.launcher'));
  await act(async () => {
    (view.root.findByType(TextInput).props.onChangeText as (s: string) => void)(
      'Draft',
    );
  });
  await press(t('settings.back'));
  await press(t('support.launcher'));
  expect(view.root.findByType(TextInput).props.value).toBe('Draft');
  mockUser = { id: 'another' };
  await act(async () => view.update(<SupportWidget />));
  expect(view.root.findAllByType(TextInput)).toHaveLength(0);
});
it('does not show the launcher before rollout', async () => {
  mockAvailable = false;
  await act(async () => {
    view = TestRenderer.create(<SupportWidget />) as unknown as Renderer;
  });
  expect(
    view.root.findAllByProps({ accessibilityLabel: t('support.launcher') }),
  ).toHaveLength(0);
});
it('shows a dot until the player opens the updated conversation', async () => {
  mockUpdates.mockResolvedValueOnce({ count: 1 });
  await act(async () => {
    view = TestRenderer.create(<SupportWidget />) as unknown as Renderer;
  });
  const dots = () => view.root.findAllByProps({ testID: 'support-update-dot' });
  expect(dots().length).toBeGreaterThan(0);
  await press(`${t('support.launcher')}: ${t('support.statusUpdated')}`);
  await press('open-updated');
  expect(mockUpdates).toHaveBeenCalledTimes(2);
  await press(t('settings.back'));
  expect(dots()).toHaveLength(0);
  expect(
    view.root.findAllByProps({ accessibilityLabel: t('support.launcher') })
      .length,
  ).toBeGreaterThan(0);
});
it('checks for updates again when the app comes back to the front', async () => {
  const { AppState } = jest.requireActual('react-native');
  let onChange: ((state: string) => void) | undefined;
  const remove = jest.fn();
  const listen = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((...args: unknown[]) => {
      onChange = args[1] as (state: string) => void;
      return { remove };
    });
  await act(async () => {
    view = TestRenderer.create(<SupportWidget />) as unknown as Renderer;
  });
  expect(mockUpdates).toHaveBeenCalledTimes(1);
  mockUpdates.mockResolvedValueOnce({ count: 1 });
  await act(async () => onChange?.('active'));
  expect(mockUpdates).toHaveBeenCalledTimes(2);
  expect(
    view.root.findAllByProps({ testID: 'support-update-dot' }).length,
  ).toBeGreaterThan(0);
  await act(async () => view.unmount());
  expect(remove).toHaveBeenCalled();
  listen.mockRestore();
});
it('keeps the newest count when an older count arrives late', async () => {
  const { AppState } = jest.requireActual('react-native');
  let onChange: ((state: string) => void) | undefined;
  const listen = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((...args: unknown[]) => {
      onChange = args[1] as (state: string) => void;
      return { remove: jest.fn() };
    });
  let finishFirst: (value: { count: number }) => void = () => undefined;
  mockUpdates
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishFirst = resolve;
      }),
    )
    .mockResolvedValueOnce({ count: 0 });
  await act(async () => {
    view = TestRenderer.create(<SupportWidget />) as unknown as Renderer;
  });
  await act(async () => onChange?.('active'));
  expect(mockUpdates).toHaveBeenCalledTimes(2);
  await act(async () => finishFirst({ count: 1 }));
  expect(view.root.findAllByProps({ testID: 'support-update-dot' })).toHaveLength(
    0,
  );
  listen.mockRestore();
});
