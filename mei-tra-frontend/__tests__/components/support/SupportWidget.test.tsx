import type React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { SupportWidget } from '@/components/support/SupportWidget';
import { supportApi } from '@/lib/api/support';
const mockToken = jest.fn().mockResolvedValue('session');
let mockUser = { id: 'viewer' };
let mockAvailable = true;
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, getAccessToken: mockToken }),
}));
jest.mock('@/hooks/useSupportAccess', () => ({
  useSupportAccess: () => ({ available: mockAvailable, operator: false }),
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => Object.assign((key: string) => key, { raw: () => [] }),
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: React.PropsWithChildren<{ href: string }>) => (
    <a href={href}>{children}</a>
  ),
}));
jest.mock('@/lib/api/support', () => ({
  supportApi: {
    capabilities: jest.fn(),
    get: jest.fn(),
    submit: jest.fn(),
    list: jest.fn(),
    updates: jest.fn(),
  },
}));
const api = jest.mocked(supportApi);
beforeEach(() => {
  jest.resetAllMocks();
  mockUser = { id: 'viewer' };
  mockAvailable = true;
  mockToken.mockResolvedValue('session');
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  api.updates.mockResolvedValue({ count: 0 });
});
it('opens in place, preserves the draft after Escape and returns focus to its launcher', async () => {
  render(<SupportWidget />);
  const launch = screen.getByRole('button', { name: 'launcher' });
  launch.focus();
  fireEvent.click(launch);
  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: 'Still writing' },
  });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(launch).toHaveFocus();
  fireEvent.click(launch);
  expect(screen.getByRole('textbox')).toHaveValue('Still writing');
});
it('hides when unavailable and clears the previous account draft on account change', async () => {
  const v = render(<SupportWidget />);
  fireEvent.click(screen.getByRole('button', { name: 'launcher' }));
  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: 'Private draft' },
  });
  mockUser = { id: 'someone-else' };
  v.rerender(<SupportWidget />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'launcher' }));
  expect(await screen.findByRole('textbox')).toHaveValue('');
  mockAvailable = false;
  v.rerender(<SupportWidget />);
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'launcher' }),
    ).not.toBeInTheDocument(),
  );
});

it('refreshes the retained history when the chat dialog is reopened', async () => {
  const conversation = {
    id: 'feedback',
    preview: 'Feedback',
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
  render(<SupportWidget />);
  fireEvent.click(screen.getByRole('button', { name: 'launcher' }));
  fireEvent.click(await screen.findByRole('button', { name: 'history' }));
  await screen.findByText('status.unreviewed');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(api.list).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'launcher' }));
  await screen.findByText('status.done');
  expect(api.list).toHaveBeenCalledTimes(2);
});

it('shows a dot until the player opens the updated conversation', async () => {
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
  api.updates.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({
    count: 0,
  });
  api.list.mockResolvedValue({ conversations: [updated], nextCursor: null });
  api.get.mockResolvedValue({ ...updated, messages: [] });
  render(<SupportWidget />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'launcher: statusUpdated' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'history: statusUpdated' }),
  );
  expect(
    await screen.findByRole('img', { name: 'statusUpdated' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Planned idea/ }));
  await waitFor(() => expect(api.updates).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'history' }),
    ).toBeInTheDocument(),
  );
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(
    await screen.findByRole('button', { name: 'launcher' }),
  ).toBeInTheDocument();
});

it('keeps the newest count when an older count arrives late', async () => {
  let finishFirst: (value: { count: number }) => void = () => undefined;
  api.updates
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishFirst = resolve;
      }),
    )
    .mockResolvedValueOnce({ count: 0 });
  render(<SupportWidget />);
  await waitFor(() => expect(api.updates).toHaveBeenCalledTimes(1));
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(api.updates).toHaveBeenCalledTimes(2));
  await act(async () => {
    finishFirst({ count: 1 });
  });
  expect(screen.getByRole('button', { name: 'launcher' })).toBeInTheDocument();
});
