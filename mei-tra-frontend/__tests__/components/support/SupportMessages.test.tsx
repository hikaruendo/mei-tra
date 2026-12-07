import type React from 'react';
import { render, screen } from '@testing-library/react';
import { SupportMessages } from '@/components/support/SupportMessages';

jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ href, children }: React.PropsWithChildren<{ href: string }>) => (
    <a href={href}>{children}</a>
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

it('links the submitting player once for operators and keeps the AI summary without raw source metadata', () => {
  render(<SupportMessages conversation={conversation} operator />);
  expect(screen.getByRole('link', { name: 'playerProfile' })).toHaveAttribute(
    'href',
    `/players/${conversation.authorUserId}`,
  );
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
