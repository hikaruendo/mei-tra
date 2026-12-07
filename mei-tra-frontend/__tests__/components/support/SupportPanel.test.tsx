import type React from 'react';
import { randomUUID } from 'node:crypto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SupportPanel } from '@/components/support/SupportPanel';
import { supportApi } from '@/lib/api/support';
const mockToken = jest.fn().mockResolvedValue('test-session');
let mockUser: { id: string } | null = { id: 'viewer' };
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, getAccessToken: mockToken }),
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () =>
    Object.assign((key: string) => key, { raw: () => ['Long privacy detail'] }),
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: React.PropsWithChildren<{ href: string }>) => (
    <a href={href}>{children}</a>
  ),
}));
jest.mock('@/lib/api/support', () => ({
  supportApi: {
    capabilities: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    submit: jest.fn(),
  },
}));
const api = jest.mocked(supportApi);
const conversation = {
  id: 'case',
  aiConsentVersion: 1,
  preview: 'Saved feedback',
  owned: true,
  locale: 'en' as const,
  status: 'unreviewed' as const,
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
  messages: [
    {
      id: 'message',
      body: 'Saved feedback',
      answer: null,
      summary: null,
      state: 'unavailable' as const,
      context: { screen: 'help' },
      createdAt: '2026-12-01',
      expiresAt: '2027-01-01',
    },
  ],
};
const empty = { conversations: [], nextCursor: null };
beforeEach(() => {
  jest.resetAllMocks();
  HTMLElement.prototype.scrollIntoView = jest.fn();
  mockToken.mockResolvedValue('test-session');
  mockUser = { id: 'viewer' };
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: randomUUID,
  });
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  api.list.mockResolvedValue(empty);
  api.get.mockResolvedValue(conversation);
});
it('starts with a focused composer, keeping history and detailed policy off the main flow', async () => {
  render(<SupportPanel />);
  await screen.findByRole('textbox');
  expect(screen.getByRole('button', { name: 'send' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'send' })).toHaveTextContent(
    'sendLabel',
  );
  expect(api.list).not.toHaveBeenCalled();
  expect(screen.getByText('dataUseSummary.retention.body')).not.toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'aiConsent' })).not.toBeChecked();
  expect(screen.getByText('shortDisclosure')).toBeVisible();
  expect(screen.queryByText('Long privacy detail')).not.toBeInTheDocument();
});
it('requires an explicit choice before sending, and asks again for a new conversation', async () => {
  api.submit.mockResolvedValue(conversation);
  render(<SupportPanel />);
  const input = await screen.findByRole('textbox');
  fireEvent.change(input, { target: { value: 'Feedback' } });
  expect(screen.getByRole('button', { name: 'send' })).toBeDisabled();
  fireEvent.submit(input.closest('form')!);
  expect(api.submit).not.toHaveBeenCalled();
  const checkbox = screen.getByRole('checkbox', { name: 'aiConsent' });
  fireEvent.click(checkbox);
  fireEvent.click(checkbox);
  fireEvent.submit(input.closest('form')!);
  expect(api.submit).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await screen.findByText('Saved feedback');
  expect(api.submit.mock.calls[0][1].aiConsentVersion).toBe(1);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'write' }));
  expect(screen.getByRole('checkbox', { name: 'aiConsent' })).not.toBeChecked();
});
it('preserves the draft and retry identity even after visiting history', async () => {
  api.submit
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(conversation);
  render(<SupportPanel />);
  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: 'Feedback' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'aiConsent' }));
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('textbox')).toHaveValue('Feedback');
  fireEvent.click(screen.getByRole('button', { name: 'history' }));
  await waitFor(() => expect(api.list).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'write' }));
  expect(screen.getByRole('textbox')).toHaveValue('Feedback');
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await screen.findByText('Saved feedback');
  expect(api.submit.mock.calls[0][0]).toBe(api.submit.mock.calls[1][0]);
  expect(api.submit.mock.calls[0][1]).toEqual(api.submit.mock.calls[1][1]);
  expect(screen.getByText('noAnswer')).toBeInTheDocument();
  expect(api.submit.mock.calls[0][1].context.screen).toBe('rooms');
});
it('loads older history on demand without comparison controls', async () => {
  const cursor = { id: 'boundary', updatedAt: '2026-12-01T00:00:00.123456Z' };
  const older = {
    ...conversation,
    id: 'older',
    preview: 'Older feedback',
  };
  api.list
    .mockResolvedValueOnce({
      conversations: [conversation],
      nextCursor: cursor,
    })
    .mockResolvedValueOnce({ conversations: [older], nextCursor: null });
  api.get.mockResolvedValue(older);
  render(<SupportPanel />);
  await screen.findByRole('textbox');
  fireEvent.click(screen.getByRole('button', { name: 'history' }));
  await screen.findByRole('button', { name: /Saved feedback/ });
  fireEvent.click(screen.getByRole('button', { name: 'loadMore' }));
  await screen.findByRole('button', { name: /Older feedback/ });
  expect(api.list.mock.calls[1][1]).toEqual(cursor);
  expect(
    screen.queryByRole('button', { name: 'loadMore' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Older feedback/ }));
  await screen.findByText('Saved feedback');
  fireEvent.click(screen.getByText('chatSettings'));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
it('does not show a composer for a conversation still loading or an unavailable thread', async () => {
  api.list.mockResolvedValue({
    conversations: [conversation],
    nextCursor: null,
  });
  let reject!: (value: Error) => void;
  api.get.mockReturnValue(
    new Promise((_resolve, fail) => {
      reject = fail;
    }),
  );
  render(<SupportPanel />);
  await screen.findByRole('textbox');
  fireEvent.click(screen.getByRole('button', { name: 'history' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Saved feedback/ }),
  );
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  reject(new Error('deleted'));
  await screen.findByRole('alert');
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
it('removes the previous account conversation when auth changes', async () => {
  api.list.mockResolvedValue({
    conversations: [conversation],
    nextCursor: null,
  });
  const view = render(<SupportPanel />);
  await screen.findByRole('textbox');
  fireEvent.click(screen.getByRole('button', { name: 'history' }));
  fireEvent.click(
    await screen.findByRole('button', { name: /Saved feedback/ }),
  );
  await screen.findByText('Saved feedback');
  mockUser = { id: 'other-account' };
  api.list.mockResolvedValue(empty);
  view.rerender(<SupportPanel />);
  await waitFor(() =>
    expect(screen.queryByText('Saved feedback')).not.toBeInTheDocument(),
  );
});

it('offers a recovery action instead of showing an endless loader after an access failure', async () => {
  api.capabilities
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ available: true, operator: false });
  render(<SupportPanel />);
  await screen.findByRole('alert');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'retry' }));
  await screen.findByRole('textbox');
});

it('keeps a conversation in place, sends follow-ups on the same thread, and prevents rapid duplicate sends', async () => {
  const answered = {
    ...conversation,
    messages: [
      {
        ...conversation.messages[0],
        state: 'answered' as const,
        answer: 'Here is the rule.',
      },
    ],
  };
  api.submit.mockResolvedValue(answered);
  render(<SupportPanel />);
  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: 'First question' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: 'aiConsent' }));
  const send = screen.getByRole('button', { name: 'send' });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByText('Here is the rule.');
  expect(api.submit).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'And then?' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await waitFor(() => expect(api.submit).toHaveBeenCalledTimes(2));
  expect(api.submit.mock.calls[1][0]).toBe('case');
  expect(api.submit.mock.calls[1][1].body).toBe('And then?');
  expect(screen.getByRole('textbox')).toBeInTheDocument();
});

it.each([false, true])(
  'shows the operator entry only for the operator capability (%s)',
  async (operator) => {
    api.capabilities.mockResolvedValue({ available: true, operator });
    render(<SupportPanel />);
    await screen.findByRole('textbox');
    fireEvent.click(screen.getByText('chatSettings'));
    if (operator)
      expect(screen.getByRole('link', { name: /manage/ })).toHaveAttribute(
        'href',
        '/support/admin',
      );
    else
      expect(
        screen.queryByRole('link', { name: /manage/ }),
      ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'readPrivacy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.queryByText('Long privacy detail')).not.toBeInTheDocument();
  },
);

it('discards an old history response after hiding and reactivating the panel', async () => {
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
  const panel = render(<SupportPanel active />);
  await screen.findByRole('textbox');
  fireEvent.click(screen.getByRole('button', { name: 'history' }));
  await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
  panel.rerender(<SupportPanel active={false} />);
  panel.rerender(<SupportPanel active />);
  await screen.findByText('status.done');
  finishOld({ conversations: [conversation], nextCursor: null });
  await waitFor(() =>
    expect(
      screen.queryByText('status.unreviewed'),
    ).not.toBeInTheDocument(),
  );
  expect(api.list).toHaveBeenCalledTimes(2);
});
