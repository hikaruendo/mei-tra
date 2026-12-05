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
  useTranslations: () => Object.assign((key: string) => key, { raw: () => [] }),
}));
jest.mock('@/lib/api/support', () => ({
  supportApi: {
    capabilities: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    submit: jest.fn(),
    consent: jest.fn(),
  },
}));
const api = jest.mocked(supportApi);
const conversation = {
  id: 'case',
  owned: true,
  locale: 'en' as const,
  status: 'unreviewed' as const,
  comparisonAllowed: false,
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
beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: randomUUID,
  });
  mockUser = { id: 'viewer' };
  api.capabilities.mockResolvedValue({ available: true, operator: false });
  api.list.mockResolvedValue([]);
  api.get.mockResolvedValue(conversation);
});
it('keeps a failed draft and retries the same message identity before showing receipt', async () => {
  api.submit
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(conversation);
  render(<SupportPanel />);
  fireEvent.change(await screen.findByRole('textbox'), {
    target: { value: 'Feedback' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('textbox')).toHaveValue('Feedback');
  expect(screen.queryByText(/received/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await screen.findByText('Saved feedback');
  expect(api.submit.mock.calls[0][0]).toBe(api.submit.mock.calls[1][0]);
  expect(api.submit.mock.calls[0][1]).toEqual(api.submit.mock.calls[1][1]);
  expect(screen.getByText('noAnswer')).toBeInTheDocument();
  expect(screen.getByRole('checkbox')).not.toBeChecked();
});
it('disables sending while loading a different conversation', async () => {
  api.list.mockResolvedValue([conversation]);
  let finish!: (value: typeof conversation) => void;
  api.get.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<SupportPanel />);
  const old = await screen.findByRole('button', { name: /unreviewed/ });
  fireEvent.click(old);
  expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'send' })).toBeDisabled();
  finish(conversation);
  await screen.findByText('Saved feedback');
  expect(screen.getByRole('textbox')).not.toBeDisabled();
});
it('removes the previous account conversation when auth changes', async () => {
  api.list.mockResolvedValue([conversation]);
  const view = render(<SupportPanel />);
  fireEvent.click(await screen.findByRole('button', { name: /unreviewed/ }));
  await screen.findByText('Saved feedback');
  mockUser = { id: 'other-account' };
  api.list.mockResolvedValue([]);
  view.rerender(<SupportPanel />);
  await waitFor(() =>
    expect(screen.queryByText('Saved feedback')).not.toBeInTheDocument(),
  );
});
