import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GameDock } from '@/components/game/GameDock';

jest.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) => namespace === 'support' ? `support.${key}` : key,
}));

const mockStrengthOrderDock = jest.fn(
  ({ placement }: { placement?: string }) => <div>strength dock {placement}</div>,
);
const mockChatDock = jest.fn(
  ({ placement }: { placement?: string }) => <div>chat dock {placement}</div>,
);
const mockGameHistoryDock = jest.fn(
  ({ defaultOpen }: { defaultOpen?: boolean }) => (
    <div>history dock {defaultOpen ? 'open' : 'closed'}</div>
  ),
);

jest.mock('@/components/game/StrengthOrderDock', () => ({
  StrengthOrderDock: (props: { placement?: string }) => mockStrengthOrderDock(props),
}));

jest.mock('@/components/social/ChatDock', () => ({
  ChatDock: (props: { placement?: string }) => mockChatDock(props),
}));

jest.mock('@/components/game/GameHistoryDock', () => ({
  GameHistoryDock: (props: { defaultOpen?: boolean }) => mockGameHistoryDock(props),
}));

describe('GameDock', () => {
  beforeEach(() => {
    mockStrengthOrderDock.mockClear();
    mockChatDock.mockClear();
    mockGameHistoryDock.mockClear();
  });

  const mockMatchMedia = (matches: boolean) => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  };

  it('reads only the current match in the in-game history dock', () => {
    mockMatchMedia(false);

    const dock = (matchId: string) => (
      <GameDock
        roomId="room-1"
        matchId={matchId}
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
      />
    );
    const { rerender } = render(dock('match-1'));
    fireEvent.click(screen.getByRole('button', { name: 'title' }));
    rerender(dock('match-2'));

    expect(mockGameHistoryDock).toHaveBeenLastCalledWith(
      expect.objectContaining({ roomId: 'room-1', matchId: 'match-2' }),
    );
  });

  it('opens the in-game history dock from the top bar', () => {
    mockMatchMedia(false);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
      />,
    );

    expect(screen.getByText('strength dock topbar')).toBeInTheDocument();
    expect(screen.getByText('chat dock topbar')).toBeInTheDocument();
    const historyButton = screen.getByRole('button', { name: 'title' });
    expect(historyButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(historyButton);

    expect(screen.getByText('history dock open')).toBeInTheDocument();
    expect(historyButton).toHaveAttribute('aria-expanded', 'true');
  });

  it('closes the in-game history dock when clicking outside the dock', () => {
    mockMatchMedia(false);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'title' }));
    expect(screen.getByText('history dock open')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);

    expect(screen.queryByText('history dock open')).not.toBeInTheDocument();
  });

  it('keeps the in-game history dock open when interacting inside it', () => {
    mockMatchMedia(false);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'title' }));
    fireEvent.mouseDown(screen.getByText('history dock open'));

    expect(screen.getByText('history dock open')).toBeInTheDocument();
  });

  it('uses a single mobile menu while keeping the chat dock mounted', async () => {
    mockMatchMedia(true);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
      />,
    );

    await waitFor(() => {
      expect(mockChatDock).toHaveBeenLastCalledWith(
        expect.objectContaining({ placement: 'menu' }),
      );
    });

    const menuButton = screen.getByRole('button', { name: 'menu' });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('strength dock topbar')).toBeInTheDocument();
    expect(screen.getByText('chat dock menu')).toBeInTheDocument();
  });

  it('includes the leave action in the mobile menu', async () => {
    mockMatchMedia(true);
    const onLeaveRequest = jest.fn();

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="normal"
        gamePhase="play"
        onLeaveRequest={onLeaveRequest}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'menu' })).toBeInTheDocument();
    });

    const menuButton = screen.getByRole('button', { name: 'menu' });
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('button', { name: 'leave' }));

    expect(onLeaveRequest).toHaveBeenCalledTimes(1);
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the chombo report from the dock and closes it on an outside click', () => {
    mockMatchMedia(false);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="pro"
        gamePhase="play"
        chomboReport={<div>chombo report form</div>}
      />,
    );

    const chomboButton = screen.getByRole('button', { name: 'dockLabel' });
    expect(chomboButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('chombo report form')).not.toBeInTheDocument();

    fireEvent.click(chomboButton);

    expect(screen.getByText('chombo report form')).toBeInTheDocument();
    expect(chomboButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.mouseDown(screen.getByText('chombo report form'));
    expect(screen.getByText('chombo report form')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('chombo report form')).not.toBeInTheDocument();
  });

  it('puts the open action next to chombo and closes the menu before asking', async () => {
    mockMatchMedia(true);
    const onOpenRequest = jest.fn();

    const { rerender } = render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="pro"
        gamePhase="play"
        chomboReport={<div>chombo report form</div>}
        onOpenRequest={onOpenRequest}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'menu' })).toBeInTheDocument();
    });
    const menuButton = screen.getByRole('button', { name: 'menu' });
    fireEvent.click(menuButton);

    const labels = screen
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(labels.indexOf('openAction')).toBe(labels.indexOf('dockLabel') + 1);

    fireEvent.click(screen.getByRole('button', { name: 'openAction' }));
    expect(onOpenRequest).toHaveBeenCalledTimes(1);
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    rerender(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="pro"
        gamePhase="play"
        chomboReport={<div>chombo report form</div>}
      />,
    );
    fireEvent.click(menuButton);
    expect(screen.queryByRole('button', { name: 'openAction' })).not.toBeInTheDocument();
  });

  it('offers no chombo button when there is no report to show', () => {
    mockMatchMedia(false);

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="pro"
        gamePhase="blow"
      />,
    );

    expect(screen.queryByRole('button', { name: 'dockLabel' })).not.toBeInTheDocument();
  });

  it('opens the chombo scenarios without a report and closes after one is chosen', () => {
    mockMatchMedia(false);
    const onSetupChomboScenario = jest.fn();

    render(
      <GameDock
        roomId="room-1"
        gameStarted
        currentTrump={null}
        gameMode="pro"
        gamePhase="blow"
        onSetupChomboScenario={onSetupChomboScenario}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'dockLabel' }));
    fireEvent.click(screen.getByText('fourJack'));

    expect(onSetupChomboScenario).toHaveBeenCalledWith('four-jack');
    expect(screen.queryByText('fourJack')).not.toBeInTheDocument();
  });
  it('does not offer the lobby chatbot during a game', () => {
    mockMatchMedia(true);
    render(<GameDock roomId="room-1" gameStarted currentTrump={null} gameMode="normal" gamePhase="play" />);
    fireEvent.click(screen.getByRole('button', { name: 'menu' }));
    expect(screen.queryByRole('button', { name: 'support.title' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

});
