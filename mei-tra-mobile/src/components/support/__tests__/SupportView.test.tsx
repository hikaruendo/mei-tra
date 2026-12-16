import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { Button } from '@/components/ui/Button';
import { SupportView } from '../SupportView';
import { supportApi } from '@/lib/support-api';
import { getLocale, setLocale, t } from '@/i18n';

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
const originalLocale = getLocale();
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
type Renderer = {
  root: {
    findByType: (type: unknown) => Node;
    findAllByType: (type: unknown) => Node[];
    findAllByProps: (props: Record<string, unknown>) => Node[];
  };
  update: (node: React.ReactNode) => void;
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
  setLocale(originalLocale);
});
it.each(['ja', 'en'] as const)(
  'shows each conversation status in %s history',
  async (locale) => {
    setLocale(locale);
    const statuses = ['unreviewed', 'planned', 'done'] as const;
    const labels =
      locale === 'ja'
        ? ['未確認', '対応予定', '対応済み']
        : ['Unreviewed', 'Planned', 'Done'];
    api.list.mockResolvedValue({
      conversations: statuses.map((status) => ({
        id: status,
        preview: `Feedback ${status}`,
        locale,
        status,
        createdAt: '2026-12-07',
        updatedAt: '2026-12-07',
      })),
      nextCursor: null,
    });
    await act(async () => {
      view = TestRenderer.create(<SupportView />) as unknown as Renderer;
    });
    await press(t('support.history'));
    statuses.forEach((status, index) => {
      const row = view.root.findAllByProps({
        testID: `support-history-${status}`,
      })[0];
      expect(textOf(row)).toContain(labels[index]);
    });
  },
);

it('shows an updated operator status when history is reopened', async () => {
  const conversation = {
    id: 'feedback',
    preview: 'My feedback',
    locale: 'en' as const,
    createdAt: '2026-12-07',
    updatedAt: '2026-12-07',
  };
  api.list
    .mockResolvedValueOnce({
      conversations: [{ ...conversation, status: 'unreviewed' }],
      nextCursor: null,
    })
    .mockResolvedValueOnce({
      conversations: [{ ...conversation, status: 'done' }],
      nextCursor: null,
    });
  await act(async () => {
    view = TestRenderer.create(<SupportView />) as unknown as Renderer;
  });
  await press(t('support.history'));
  expect(
    textOf(view.root.findAllByProps({ testID: 'support-history-feedback' })[0]),
  ).toContain(t('support.status.unreviewed'));
  await press(t('support.write'));
  await press(t('support.history'));
  const row = view.root.findAllByProps({
    testID: 'support-history-feedback',
  })[0];
  expect(textOf(row)).toContain(t('support.status.done'));
  expect(textOf(row)).not.toContain(t('support.status.unreviewed'));
});
it('marks updated rows and clears the mark once the player opens one', async () => {
  const updated = {
    id: 'updated',
    preview: 'Planned idea',
    locale: 'en' as const,
    status: 'planned' as const,
    createdAt: '2026-12-07',
    updatedAt: '2026-12-07',
    owned: true,
    hasUpdate: true,
  };
  api.list.mockResolvedValue({ conversations: [updated], nextCursor: null });
  api.get.mockResolvedValue({ ...updated, messages: [] });
  const onUpdateSeen = jest.fn();
  await act(async () => {
    view = TestRenderer.create(
      <SupportView hasUpdates onUpdateSeen={onUpdateSeen} />,
    ) as unknown as Renderer;
  });
  expect(
    view.root.findAllByProps({ testID: 'support-history-tab-dot' }).length,
  ).toBeGreaterThan(0);
  await press(`${t('support.history')}: ${t('support.statusUpdated')}`);
  expect(
    view.root.findAllByProps({ testID: 'support-history-dot-updated' }).length,
  ).toBeGreaterThan(0);
  const row = view.root.findAllByProps({ testID: 'support-history-updated' })[0];
  await act(async () => {
    await (row.props.onPress as () => Promise<void>)();
  });
  expect(onUpdateSeen).toHaveBeenCalledTimes(1);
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
  expect(api.list).toHaveBeenCalledWith('test-session', null, expect.any(AbortSignal));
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

it('refreshes history status when the retained chat is closed and reopened', async () => {
  const conversation = {
    id: 'feedback',
    preview: 'My feedback',
    locale: 'en' as const,
    createdAt: '2026-12-07',
    updatedAt: '2026-12-07',
  };
  api.list
    .mockResolvedValueOnce({
      conversations: [{ ...conversation, status: 'unreviewed' }],
      nextCursor: null,
    })
    .mockResolvedValueOnce({
      conversations: [{ ...conversation, status: 'done' }],
      nextCursor: null,
    });
  await act(async () => {
    view = TestRenderer.create(
      <SupportView active />,
    ) as unknown as Renderer;
  });
  await press(t('support.history'));
  expect(
    textOf(
      view.root.findAllByProps({ testID: 'support-history-feedback' })[0],
    ),
  ).toContain(t('support.status.unreviewed'));
  await act(async () => view.update(<SupportView active={false} />));
  expect(api.list).toHaveBeenCalledTimes(1);
  await act(async () => view.update(<SupportView active />));
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(
    textOf(
      view.root.findAllByProps({ testID: 'support-history-feedback' })[0],
    ),
  ).toContain(t('support.status.done'));
});

it('ignores an old history response that arrives after closing and reopening', async () => {
  const conversation = {
    id: 'feedback',
    locale: 'en' as const,
    createdAt: '2026-12-07',
    updatedAt: '2026-12-07',
  };
  let finishOld!: (page: Awaited<ReturnType<typeof api.list>>) => void;
  api.list
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishOld = resolve;
      }),
    )
    .mockResolvedValueOnce({
      conversations: [{ ...conversation, status: 'done' }],
      nextCursor: null,
    });
  await act(async () => {
    view = TestRenderer.create(
      <SupportView active />,
    ) as unknown as Renderer;
  });
  await press(t('support.history'));
  await act(async () => view.update(<SupportView active={false} />));
  await act(async () => view.update(<SupportView active />));
  expect(api.list).toHaveBeenCalledTimes(2);
  await act(async () =>
    finishOld({
      conversations: [{ ...conversation, status: 'unreviewed' }],
      nextCursor: null,
    }),
  );
  const row = view.root.findAllByProps({
    testID: 'support-history-feedback',
  })[0];
  expect(textOf(row)).toContain(t('support.status.done'));
  expect(textOf(row)).not.toContain(t('support.status.unreviewed'));
});

it('does not fetch history when reopening the composer', async () => {
  await act(async () => {
    view = TestRenderer.create(
      <SupportView active />,
    ) as unknown as Renderer;
  });
  await act(async () => view.update(<SupportView active={false} />));
  await act(async () => view.update(<SupportView active />));
  expect(api.list).not.toHaveBeenCalled();
});
