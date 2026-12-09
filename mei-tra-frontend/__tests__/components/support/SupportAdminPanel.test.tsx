import type React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { SupportAdminPanel } from '@/components/support/SupportAdminPanel';
import { supportApi } from '@/lib/api/support';
const mockNotFound = jest.fn();
jest.mock('next/navigation', () => ({ notFound: () => mockNotFound() }));
const mockToken = jest.fn().mockResolvedValue('session');
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'operator' }, getAccessToken: mockToken }),
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ href, children }: React.PropsWithChildren<{ href: string }>) => (
    <a href={href}>{children}</a>
  ),
}));
jest.mock('@/lib/api/support', () => ({
  supportApi: {
    capabilities: jest.fn(),
    adminConversations: jest.fn(),
    get: jest.fn(),
    status: jest.fn(),
    admin: jest.fn(),
    settings: jest.fn(),
  },
}));
const api = jest.mocked(supportApi);
const settings = {
  paused: true,
  provider: 'api' as const,
  rollout: 'operators' as const,
  pilotIds: [],
};
beforeEach(() => {
  jest.resetAllMocks();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  mockToken.mockResolvedValue('session');
  api.capabilities.mockResolvedValue({ available: true, operator: true });
  api.adminConversations.mockResolvedValue({
    conversations: [],
    nextCursor: null,
  });
  api.admin.mockResolvedValue({ settings, estimatedYen: 0, reservedYen: 0 });
});
it('loads only the selected task instead of combining inbox, settings and comparisons', async () => {
  render(<SupportAdminPanel />);
  await screen.findByText('emptyOpenInbox');
  expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  expect(api.admin).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'adminSettings' }));
  await screen.findByRole('button', { name: 'save' });
  expect(screen.queryByText('emptyOpenInbox')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('tab', { name: 'comparisonTab' }),
  ).not.toBeInTheDocument();
});
it('keeps operator data behind the registered operator capability', async () => {
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  render(<SupportAdminPanel />);
  await waitFor(() => expect(mockNotFound).toHaveBeenCalled());
  expect(screen.queryByText('operator')).not.toBeInTheDocument();
  expect(api.adminConversations).not.toHaveBeenCalled();
  expect(api.admin).not.toHaveBeenCalled();
});
it('opens older unreviewed inbox conversations through the next page', async () => {
  const cursor = { id: 'boundary', updatedAt: '2026-12-01T00:00:00.123456Z' };
  const conversation = {
    id: 'old',
    preview: 'Old unreviewed request',
    locale: 'en' as const,
    status: 'unreviewed' as const,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    messages: [],
  };
  api.adminConversations
    .mockResolvedValueOnce({ conversations: [], nextCursor: cursor })
    .mockResolvedValueOnce({ conversations: [conversation], nextCursor: null });
  api.get.mockResolvedValue(conversation);
  render(<SupportAdminPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'loadMore' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Old unreviewed request/ }),
  );
  await screen.findByRole('button', { name: 'status.planned' });
  api.status.mockResolvedValue({ ...conversation, status: 'planned' });
  fireEvent.click(screen.getByRole('button', { name: 'status.planned' }));
  await screen.findByText('statusSaved');
  fireEvent.click(screen.getByRole('button', { name: /backToInbox/ }));
  await screen.findByRole('button', {
    name: /Old unreviewed request.*status.planned/,
  });
  expect(api.adminConversations).toHaveBeenCalledTimes(2);
  expect(api.adminConversations.mock.calls[1][1]).toEqual(cursor);
  expect(
    screen.queryByRole('button', { name: 'loadMore' }),
  ).not.toBeInTheDocument();
});
it('saves settings once explicitly, preserving a typed unsaved configuration', async () => {
  api.settings.mockResolvedValue({ settings, estimatedYen: 0, reservedYen: 0 });
  render(<SupportAdminPanel />);
  await screen.findByText('emptyOpenInbox');
  fireEvent.click(screen.getByRole('tab', { name: 'adminSettings' }));
  await screen.findByRole('button', { name: 'save' });
  fireEvent.change(screen.getByRole('combobox', { name: 'rollout' }), {
    target: { value: 'pilot' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'pilotIds' }), {
    target: { value: '10000001-0000-4000-8000-000000000001' },
  });
  expect(api.settings).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() =>
    expect(api.settings).toHaveBeenCalledWith(
      {
        ...settings,
        rollout: 'pilot',
        pilotIds: ['10000001-0000-4000-8000-000000000001'],
      },
      'session',
    ),
  );
});

const inquiry = (id: string, status: 'unreviewed' | 'planned' | 'done') => ({
  id,
  status,
  preview: `Request ${id}`,
  locale: 'en' as const,
  createdAt: '2026-12-09',
  updatedAt: '2026-12-09',
  messages: [],
});
it('defaults to open inquiries and toggles all inquiries in both directions', async () => {
  api.adminConversations.mockImplementation(
    async (_token, _cursor, _signal, view) => ({
      conversations:
        view === 'all'
          ? [inquiry('open', 'unreviewed'), inquiry('done', 'done')]
          : [inquiry('open', 'unreviewed')],
      nextCursor: null,
    }),
  );
  render(<SupportAdminPanel />);
  await screen.findByRole('button', { name: /Request open/ });
  const toggle = screen.getByRole('switch', { name: 'showAllInquiries' });
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(api.adminConversations).toHaveBeenLastCalledWith(
    'session',
    null,
    expect.any(AbortSignal),
    'open',
  );
  expect(
    screen.queryByRole('button', { name: /Request done/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(toggle);
  await screen.findByRole('button', { name: /Request done/ });
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(toggle);
  await screen.findByRole('button', { name: /Request open/ });
  expect(
    screen.queryByRole('button', { name: /Request done/ }),
  ).not.toBeInTheDocument();
  expect(api.adminConversations).toHaveBeenLastCalledWith(
    'session',
    null,
    expect.any(AbortSignal),
    'open',
  );
});
it('hides a completed inquiry on returning to the inbox and restores it in all view', async () => {
  const conversation = inquiry('finish', 'planned');
  api.adminConversations.mockResolvedValue({
    conversations: [conversation],
    nextCursor: null,
  });
  api.get.mockResolvedValue(conversation);
  api.status.mockResolvedValue({ ...conversation, status: 'done' });
  render(<SupportAdminPanel />);
  fireEvent.click(
    await screen.findByRole('button', { name: /Request finish/ }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'status.done' }));
  await screen.findByText('statusSaved');
  fireEvent.click(screen.getByRole('button', { name: /backToInbox/ }));
  await screen.findByText('emptyOpenInbox');
  expect(
    screen.queryByRole('button', { name: /Request finish/ }),
  ).not.toBeInTheDocument();
  api.adminConversations.mockResolvedValue({
    conversations: [{ ...conversation, status: 'done' }],
    nextCursor: null,
  });
  fireEvent.click(screen.getByRole('switch', { name: 'showAllInquiries' }));
  await screen.findByRole('button', { name: /Request finish.*status.done/ });
});
it('discards a late response after switching the inbox view', async () => {
  let complete!: (value: {
    conversations: ReturnType<typeof inquiry>[];
    nextCursor: null;
  }) => void;
  api.adminConversations
    .mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    )
    .mockResolvedValueOnce({
      conversations: [inquiry('all', 'done')],
      nextCursor: null,
    });
  render(<SupportAdminPanel />);
  const toggle = await screen.findByRole('switch', {
    name: 'showAllInquiries',
  });
  await waitFor(() => expect(api.adminConversations).toHaveBeenCalledTimes(1));
  fireEvent.click(toggle);
  await screen.findByRole('button', { name: /Request all/ });
  await act(async () =>
    complete({
      conversations: [inquiry('stale', 'planned')],
      nextCursor: null,
    }),
  );
  expect(
    screen.getByRole('button', { name: /Request all/ }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /Request stale/ }),
  ).not.toBeInTheDocument();
});
it('uses the selected view on every page and resets the cursor when toggled', async () => {
  const cursor = { id: 'boundary', updatedAt: '2026-12-01T00:00:00.123456Z' };
  api.adminConversations
    .mockResolvedValueOnce({
      conversations: [inquiry('first', 'planned')],
      nextCursor: cursor,
    })
    .mockResolvedValueOnce({
      conversations: [inquiry('older', 'unreviewed')],
      nextCursor: null,
    })
    .mockResolvedValueOnce({
      conversations: [inquiry('all', 'done')],
      nextCursor: null,
    });
  render(<SupportAdminPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'loadMore' }));
  await screen.findByRole('button', { name: /Request older/ });
  expect(api.adminConversations).toHaveBeenLastCalledWith(
    'session',
    cursor,
    expect.any(AbortSignal),
    'open',
  );
  fireEvent.click(screen.getByRole('switch', { name: 'showAllInquiries' }));
  await screen.findByRole('button', { name: /Request all/ });
  expect(api.adminConversations).toHaveBeenLastCalledWith(
    'session',
    null,
    expect.any(AbortSignal),
    'all',
  );
  expect(
    screen.queryByRole('button', { name: /Request older/ }),
  ).not.toBeInTheDocument();
});

it('does not claim the inbox is empty while an older page is available', async () => {
  api.adminConversations.mockResolvedValueOnce({
    conversations: [],
    nextCursor: { id: 'boundary', updatedAt: '2026-12-01T00:00:00Z' },
  });
  render(<SupportAdminPanel />);
  await screen.findByRole('button', { name: 'loadMore' });
  expect(screen.queryByText('emptyOpenInbox')).not.toBeInTheDocument();
});
