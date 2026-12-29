import { render, screen } from '@testing-library/react';
import { TutorialWhitepaper } from '@/components/tutorial/whitepaper/TutorialWhitepaper';
import en from '@/messages/en.json';
import ja from '@/messages/ja.json';

let mockMessages: Record<string, unknown> = {};
jest.mock('next-intl', () => ({
  useLocale: () => 'ja',
  useTranslations: (namespace: string) => (key: string) =>
    [...namespace.split('.'), ...key.split('.')].reduce<unknown>(
      (value, part) => (value as Record<string, unknown> | undefined)?.[part],
      mockMessages,
    ) ?? key,
}));

beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});

it.each([
  ['ja', ja, '吹き始めと吹き上げ', /反時計回りに1人ずつ移ります/],
  ['en', en, 'First and Last Bidder', /both roles move one seat counterclockwise/],
])('explains who bids first and how it moves each round (%s)', (_locale, messages, title, move) => {
  mockMessages = messages;
  render(<TutorialWhitepaper />);
  expect(screen.getByText(title)).toBeInTheDocument();
  expect(screen.getByText(move)).toBeInTheDocument();
});
