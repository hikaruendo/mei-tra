import type React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SupportMessages } from '@/components/support/SupportMessages';

const mockToken = jest.fn().mockResolvedValue('session');
const mockFetchProfile = jest.fn();
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'operator' }, getAccessToken: mockToken }) }));
jest.mock('@/lib/api/public-player-profile', () => ({ publicPlayerProfileApi: { fetchProfile: (...args: unknown[]) => mockFetchProfile(...args) } }));

jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

const conversation = {
  id: 'conversation',
  authorUserId: '10000001-0000-4000-8000-000000000001',
  locale: 'en' as const,
  status: 'unreviewed' as const,
  createdAt: '2026-12-07',
  updatedAt: '2026-12-07',
  messages: [
    {
      id: 'message',
      body: 'The cards are too small.',
      answer: 'Which cards are hard to read?',
      summary: 'Player reports small cards; the affected cards are unknown.',
      state: 'answered' as const,
      context: { screen: 'rooms', version: 'web' },
      createdAt: '2026-12-07',
      expiresAt: '2027-03-07',
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchProfile.mockResolvedValue({
    id: conversation.authorUserId, displayName: 'Meitra player', avatarUrl: 'https://example.test/avatar.jpg', records: {},
  });
});

it('表示名とアイコンを運営画面内に表示し、詳細へのリンクも保持する', async () => {
  render(<SupportMessages conversation={conversation} operator />);
  expect(screen.getByRole('link', { name: 'playerProfile' })).toHaveAttribute(
    'href',
    `/players/${conversation.authorUserId}`,
  );
  const link = screen.getByRole('link', { name: 'playerProfile' });
  expect(await within(link).findByText('Meitra player')).toBeVisible();
  expect(link.querySelector('img')).toHaveAttribute('src', 'https://example.test/avatar.jpg');
  expect(screen.getByText('sender')).toBeVisible();
  expect(screen.queryByText('you')).not.toBeInTheDocument();
  expect(screen.getByText('summary')).toBeInTheDocument();
  expect(
    screen.getByText(conversation.messages[0].summary),
  ).toBeInTheDocument();
  expect(screen.queryByText(/rooms|—|web/)).not.toBeInTheDocument();
});

it('keeps profile links and operator summaries out of the player chat', () => {
  render(<SupportMessages conversation={conversation} />);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(screen.getByText('you')).toBeVisible();
  expect(mockFetchProfile).not.toHaveBeenCalled();
  expect(
    screen.queryByText(conversation.messages[0].summary),
  ).not.toBeInTheDocument();
});

it('does not invent a profile link when an older backend omits the author', () => {
  render(
    <SupportMessages
      conversation={{ ...conversation, authorUserId: undefined }}
      operator
    />,
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(
    screen.getByText(conversation.messages[0].summary),
  ).toBeInTheDocument();
});

it.each(['missing', 'broken'])('画像がない場合や画像を読めない場合も名前と頭文字を表示する: %s', async (imageState) => {
  if (imageState === 'missing') mockFetchProfile.mockResolvedValueOnce({ id: conversation.authorUserId, displayName: 'Meitra player', avatarUrl: null, records: {} });
  render(<SupportMessages conversation={conversation} operator />);
  await screen.findByText('Meitra player');
  if (imageState === 'broken') fireEvent.error(screen.getByRole('link').querySelector('img')!);
  expect(screen.getByText('M')).toBeVisible();
  expect(screen.getByText('Meitra player')).toBeVisible();
});

it('会話の定期更新では投稿者のプロフィールを取り直さない', async () => {
  const { rerender } = render(<SupportMessages conversation={conversation} operator />);
  await screen.findByText('Meitra player');
  rerender(<SupportMessages conversation={{ ...conversation, status: 'done' }} operator />);
  expect(mockFetchProfile).toHaveBeenCalledTimes(1);
});

it('プロフィールを読めなくても問い合わせ本文と詳細リンクを表示する', async () => {
  mockFetchProfile.mockRejectedValueOnce(new Error('unavailable'));
  render(<SupportMessages conversation={conversation} operator />);
  const link = screen.getByRole('link', { name: 'playerProfile' });
  await waitFor(() => expect(link).toHaveAttribute('aria-busy', 'false'));
  expect(screen.getByText(conversation.messages[0].body)).toBeVisible();
  expect(link).toHaveAttribute('href', `/players/${conversation.authorUserId}`);
});

it('別の投稿者へ切り替えた後に届いた古いプロフィールを表示しない', async () => {
  let resolveOld!: (value: unknown) => void;
  mockFetchProfile.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
  mockFetchProfile.mockResolvedValueOnce({ id: 'other-author', displayName: 'Other player', avatarUrl: null, records: {} });
  const { rerender } = render(<SupportMessages conversation={conversation} operator />);
  await waitFor(() => expect(mockFetchProfile).toHaveBeenCalledTimes(1));
  rerender(<SupportMessages conversation={{ ...conversation, authorUserId: 'other-author' }} operator />);
  await screen.findByText('Other player');
  await act(async () => resolveOld({ id: conversation.authorUserId, displayName: 'Previous player', avatarUrl: null, records: {} }));
  expect(screen.queryByText('Previous player')).not.toBeInTheDocument();
  expect(screen.getByText('Other player')).toBeVisible();
});
