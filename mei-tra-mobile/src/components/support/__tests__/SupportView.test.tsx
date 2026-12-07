import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { Button } from '@/components/ui/Button';
import { SupportView } from '../SupportView';
import { supportApi } from '@/lib/support-api';
import { t } from '@/i18n';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockToken = jest.fn().mockResolvedValue('test-session');
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer' }, getAccessToken: mockToken }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: jest.fn() }));
jest.mock('@/lib/support-api', () => ({
  supportApi: {
    capabilities: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    submit: jest.fn(),
  },
}));
const api = jest.mocked(supportApi);
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = {
  root: {
    findByType: (type: unknown) => Node;
    findAllByType: (type: unknown) => Node[];
    findAllByProps: (props: Record<string, unknown>) => Node[];
  };
  unmount: () => void;
};
const textOf = (node: Node | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
let view: Renderer;
const press = async (label: string) => {
  const button = view.root
    .findAllByType(Button)
    .find(
      (n) => n.props.accessibilityLabel === label || textOf(n).includes(label),
    );
  const control =
    button ??
    view.root
      .findAllByProps({ accessibilityLabel: label })
      .find((n) => typeof n.props.onPress === 'function');
  expect(control).toBeDefined();
  await act(async () => {
    await (control!.props.onPress as () => Promise<void>)();
  });
};
beforeEach(() => {
  jest.clearAllMocks();
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  api.list.mockResolvedValue({ conversations: [], nextCursor: null });
});
afterEach(async () => {
  await act(async () => view?.unmount());
});
it('does not send before consent or after unchecking it', async () => {
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  await act(async () => {
    (view.root.findByType(TextInput).props.onChangeText as (v: string) => void)(
      'Feedback',
    );
  });
  await press(t('support.send'));
  expect(api.submit).not.toHaveBeenCalled();
  await press(t('support.aiConsent'));
  await press(t('support.aiConsent'));
  await press(t('support.send'));
  expect(api.submit).not.toHaveBeenCalled();
});
it('keeps closing available after opening history without sending the draft', async () => {
  const onClose = jest.fn();
  await act(async () => {
    view = TestRenderer.create(
      <SupportView onClose={onClose} />,
    ) as unknown as Renderer;
  });
  await act(async () => {
    (
      view.root.findByType(TextInput).props.onChangeText as (
        value: string,
      ) => void
    )('Draft');
  });
  await press(t('support.history'));
  await press(t('settings.back'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(api.submit).not.toHaveBeenCalled();
});
it('preserves an unsaved draft and its retry identity, then separates receipt from unavailable AI', async () => {
  api.submit.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    id: 'case',
    aiConsentVersion: 1,
    owned: true,
    locale: 'ja',
    status: 'unreviewed',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    messages: [
      {
        id: 'message',
        body: '操作の要望',
        answer: null,
        summary: null,
        state: 'unavailable',
        context: { screen: 'room' },
        createdAt: '2026-12-01',
        expiresAt: '2027-01-01',
      },
    ],
  });
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  await act(async () => {
    (
      view.root.findByType(TextInput).props.onChangeText as (
        value: string,
      ) => void
    )('操作の要望');
  });
  await press(t('support.aiConsent'));
  await press(t('support.send'));
  expect(view.root.findByType(TextInput).props.value).toBe('操作の要望');
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).not.toContain(
    t('support.received'),
  );
  await press(t('support.history'));
  await press(t('support.write'));
  expect(view.root.findByType(TextInput).props.value).toBe('操作の要望');
  await press(t('support.send'));
  expect(api.submit.mock.calls[0][0]).toBe(api.submit.mock.calls[1][0]);
  expect(api.submit.mock.calls[0][1]).toEqual(api.submit.mock.calls[1][1]);
  expect(api.submit.mock.calls[1][1].context).toMatchObject({
    screen: 'rooms',
  });
  expect(api.submit.mock.calls[1][1].aiConsentVersion).toBe(1);
  expect(view.root.findByType(TextInput).props.value).toBe('');
  const text = view.root.findAllByType(Text).map(textOf).join(' ');
  expect(text).toContain(t('support.received'));
  expect(text).toContain(t('support.noAnswer'));
  await press(t('support.chatSettings'));
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(
    t('support.dataUseSummary.retention.body'),
  );
});

it('keeps the initial screen focused and loads history only when requested', async () => {
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  expect(api.list).not.toHaveBeenCalled();
  const text = view.root.findAllByType(Text).map(textOf).join(' ');
  expect(text).toContain(t('support.shortDisclosure'));
  expect(text).not.toContain(t('support.retention'));
  await press(t('support.history'));
  expect(api.list).toHaveBeenCalledWith('test-session', null);
});
it('pages to and opens an older conversation', async () => {
  const cursor = { id: 'boundary', updatedAt: '2026-12-01T00:00:00.123456Z' };
  const older = {
    id: 'old',
    preview: 'Older feedback',
    owned: true,
    locale: 'en' as const,
    status: 'planned' as const,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    messages: [],
  };
  api.list
    .mockResolvedValueOnce({ conversations: [], nextCursor: cursor })
    .mockResolvedValueOnce({ conversations: [older], nextCursor: null });
  api.get.mockResolvedValue(older);
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  await press(t('support.history'));
  await press(t('support.loadMore'));
  expect(api.list.mock.calls[1][1]).toEqual(cursor);
  const row = view.root.findAllByProps({ testID: 'support-history-old' })[0];
  await act(async () => {
    (row.props.onPress as () => void)();
  });
  await press(t('support.chatSettings'));
  expect(view.root.findAllByType(Text).map(textOf).join(' ')).toContain(
    t('support.dataUseSummary.retention.body'),
  );
});

it('summarizes data use in two points and opens the full policy inside the app', async () => {
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  await press(t('support.chatSettings'));
  const text = view.root.findAllByType(Text).map(textOf).join(' ');
  expect(text).toContain(t('support.dataUseSummary.retention.body'));
  expect(text).not.toContain(t('support.privacyParagraphs.0'));
  await press(t('support.readPrivacy'));
  expect(mockPush).toHaveBeenCalledWith('/settings/privacy');
});
