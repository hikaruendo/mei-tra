import type { ComponentProps } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BlowControls } from '@/components/game/BlowControls';
import type { BlowAction, BlowDeclaration, Player } from '@/types/game.types';

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const labels: Record<string, string> = {
      currentTurn: 'Current turn:',
      selectTrump: 'Select Trump',
      selectPairs: 'Select Sets',
      declare: 'Declare',
      pass: 'Pass',
      passed: 'Passed',
      pairs: ' sets',
      slami: 'Slami (10 sets)',
      tra: 'No Tra',
      herz: 'Hell',
      daiya: 'Daiya',
      club: 'Club',
      zuppe: 'Zuppe',
    };

    return (key: string) => labels[key] ?? key;
  },
}));

const player: Player = {
  socketId: 'socket-1',
  seatId: 'player-1',
  name: 'Player 1',
  team: 0,
  handCount: 0,
};

const declaration: BlowDeclaration = {
  seatId: 'player-1',
  trumpType: 'daiya',
  numberOfPairs: 6,
  timestamp: 1,
};

const action: BlowAction = {
  type: 'declare',
  seatId: 'player-1',
  trumpType: 'daiya',
  numberOfPairs: 6,
  timestamp: 1,
};

const renderBlowControls = (
  overrides: Partial<ComponentProps<typeof BlowControls>> = {},
) =>
  render(
    <BlowControls
      isCurrentPlayer
      whoseTurn="player-1"
      selectedTrump="daiya"
      setSelectedTrump={jest.fn()}
      numberOfPairs={6}
      setNumberOfPairs={jest.fn()}
      declareBlow={jest.fn()}
      passBlow={jest.fn()}
      blowDeclarations={[declaration]}
      blowActionHistory={[action]}
      currentHighestDeclaration={declaration}
      players={[player]}
      {...overrides}
    />,
  );

describe('BlowControls', () => {
  it('marks selected and history trump labels for suit coloring', () => {
    renderBlowControls();

    const selected = screen.getByRole('button', { name: 'Daiya' });
    expect(selected).toHaveAttribute('data-trump', 'daiya');
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    const historyTrumpLabel = screen
      .getAllByText('Daiya')
      .find((element) => element.classList.contains('trumpLabel'));

    expect(historyTrumpLabel).toBeDefined();
    expect(historyTrumpLabel as HTMLElement).toBeInTheDocument();
    expect(historyTrumpLabel as HTMLElement).toHaveAttribute('data-trump', 'daiya');
  });

  it('separates long player names from declaration text', () => {
    renderBlowControls();

    const playerName = screen.getByText('Player 1');
    const historyItem = playerName.closest('div');

    expect(playerName.className).toContain('declarationPlayerName');
    expect(historyItem).toHaveAttribute('title', 'Player 1: Daiya 6 sets');
    expect(screen.getByText(/6 sets/).className).toContain('declarationText');
  });

  const myTurn = {
    selectedTrump: null,
    numberOfPairs: 0,
    blowDeclarations: [],
    blowActionHistory: [],
    currentHighestDeclaration: null,
  };
  const pairLabels = () =>
    within(screen.getByRole('group', { name: 'Select Sets' }))
      .getAllByRole('button')
      .map((button) => button.textContent);

  it('shows every choice as a button without opening anything', () => {
    const setSelectedTrump = jest.fn();
    const setNumberOfPairs = jest.fn();
    renderBlowControls({ ...myTurn, setSelectedTrump, setNumberOfPairs });

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Select Trump' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Zuppe', 'Club', 'Daiya', 'Hell', 'No Tra']);
    expect(pairLabels()).toEqual(['6 sets', '7 sets', '8 sets', '9 sets', 'Slami (10 sets)']);

    fireEvent.click(screen.getByRole('button', { name: 'Hell' }));
    fireEvent.click(screen.getByRole('button', { name: 'Slami (10 sets)' }));
    expect(setSelectedTrump).toHaveBeenCalledWith('herz');
    expect(setNumberOfPairs).toHaveBeenCalledWith(10);
    expect(screen.getByRole('button', { name: 'Declare' })).toBeDisabled();
  });

  it('offers only the pair counts that beat the highest declaration', () => {
    const rival = { ...declaration, seatId: 'player-2', numberOfPairs: 7 };
    renderBlowControls({ ...myTurn, selectedTrump: 'club', currentHighestDeclaration: rival });
    expect(pairLabels()).toEqual(['8 sets', '9 sets', 'Slami (10 sets)']);
  });

  it('keeps the choices visible but disabled on another player\'s turn', () => {
    renderBlowControls({ ...myTurn, isCurrentPlayer: false });
    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
  });
});
