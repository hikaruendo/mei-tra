import { render, screen } from '@testing-library/react';
import { asSeatId } from '@meitra/contracts/ids';
import type { ComPersonalityName, PlayerContract } from '@contracts/game';
import { ComPersonalityTag } from '@/components/game/ComPersonalityTag';
import ja from '@/messages/ja.json';
import { fromPlayerContract } from '@/types/game.types';

jest.mock('next-intl', () => ({
  useTranslations: (namespace: 'comPersonality') => (key: string) =>
    key
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)[part],
        ja[namespace],
      ),
}));

const com: PlayerContract = {
  socketId: 'com-0',
  seatId: asSeatId('seat-1'),
  name: 'COM 1',
  team: 0,
  handCount: 10,
  isCOM: true,
  comPersonality: 'trump-saver',
};

it('shows the personality the server sent for a COM, with what it means', () => {
  render(<ComPersonalityTag player={fromPlayerContract(com)} />);
  expect(screen.getByText('キリ温存')).toHaveAttribute(
    'title',
    ja.comPersonality['trump-saver'].description,
  );
});

it.each([
  ['a person who took the seat back from a COM', { ...com, isCOM: false }],
  ['a COM without a personality', { ...com, comPersonality: undefined }],
  [
    'a personality this client does not know',
    { ...com, comPersonality: 'sleepy' as ComPersonalityName },
  ],
])('shows nothing for %s', (_, player) => {
  const { container } = render(
    <ComPersonalityTag player={fromPlayerContract(player)} />,
  );
  expect(container).toBeEmptyDOMElement();
});
