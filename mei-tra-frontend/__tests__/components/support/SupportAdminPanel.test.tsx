import type React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    fixtures: jest.fn(),
    evaluations: jest.fn(),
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
  api.fixtures.mockResolvedValue([]);
  api.evaluations.mockResolvedValue([]);
});
it('loads only the selected task instead of combining inbox, settings and comparisons', async () => {
  render(<SupportAdminPanel />);
  await screen.findByText('emptyInbox');
  expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  expect(api.admin).not.toHaveBeenCalled();
  expect(api.fixtures).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'adminSettings' }));
  await screen.findByRole('button', { name: 'save' });
  expect(screen.queryByText('emptyInbox')).not.toBeInTheDocument();
  expect(api.fixtures).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('tab', { name: 'comparisonTab' }),
  ).not.toBeInTheDocument();
  expect(api.evaluations).not.toHaveBeenCalled();
});
it('keeps operator data behind the registered operator capability', async () => {
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  render(<SupportAdminPanel />);
  await waitFor(() => expect(mockNotFound).toHaveBeenCalled());
  expect(screen.queryByText('operator')).not.toBeInTheDocument();
  expect(api.adminConversations).not.toHaveBeenCalled();
  expect(api.admin).not.toHaveBeenCalled();
  expect(api.fixtures).not.toHaveBeenCalled();
});
it('opens older unreviewed inbox conversations through the next page', async () => {
  const cursor = { id: 'boundary', updatedAt: '2026-12-01T00:00:00.123456Z' };
  const conversation = {
    id: 'old',
    preview: 'Old unreviewed request',
    locale: 'en' as const,
    status: 'unreviewed' as const,
    comparisonAllowed: false,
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
  await screen.findByText('emptyInbox');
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
