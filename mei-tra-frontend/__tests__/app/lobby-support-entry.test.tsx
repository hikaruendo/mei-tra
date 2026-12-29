import type React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Home from '@/app/[locale]/page';
import RoomsPage from '@/app/[locale]/rooms/page';

let mockGame: Record<string, unknown>;
const mockEmit = jest.fn();
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'viewer' }, loading: false }),
}));
jest.mock('@/hooks/useGame', () => ({ useGame: () => mockGame }));
jest.mock('@/hooks/useRoom', () => ({
  useRoom: () => ({
    availableRooms: [],
    comStrengths: ['normal'], comPersonalities: [],
    currentRoom: null,
    isConnected: true,
    isConnecting: false,
  }),
}));
jest.mock('@/hooks/useBackendStatus', () => ({
  useBackendStatus: () => ({
    backendStatus: { status: 'ok', isStarting: false },
    isLoading: false,
  }),
}));
jest.mock('@/i18n/routing', () => ({ useRouter: () => ({ push: jest.fn() }), Link: (props: React.ComponentProps<'a'>) => <a {...props} /> }));
jest.mock('@/components/support/SupportWidget', () => ({
  SupportWidget: () => <button>Contact us</button>,
}));
jest.mock('@/components/game/GameTable', () => ({
  GameTable: ({ onLeave }: { onLeave: () => void }) => (
    <button onClick={onLeave}>Leave game</button>
  ),
}));
jest.mock('@/components/game/PreGameTable', () => ({
  PreGameTable: ({ onLeave }: { onLeave: () => void }) => (
    <button onClick={onLeave}>Leave room</button>
  ),
}));
jest.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
jest.mock('@/components/layout/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/layout/Footer', () => ({ Footer: () => null }));
jest.mock('@/components/shared/Notification', () => ({
  Notification: () => null,
}));
jest.mock('@/components/landing/LandingPage', () => ({
  LandingPage: () => null,
}));
jest.mock('@/components/auth/AuthModal', () => ({ AuthModal: () => null }));
jest.mock('@/components/auth/GuestSignInModal', () => ({
  GuestSignInModal: () => null,
}));
jest.mock('@/components/auth/UpgradeAccountModal', () => ({
  UpgradeAccountModal: () => null,
}));
jest.mock('@/components/game/GameResultExperience', () => ({
  GameResultExperience: () => null,
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockGame = {
    gameActions: {},
    setSelectedTrump: jest.fn(),
    setNumberOfPairs: jest.fn(),
    setNotification: jest.fn(),
    socket: { emit: mockEmit },
    currentSeatId: 'seat',
    isConnected: true,
  };
});
it.each([Home, RoomsPage])(
  'shows one chatbot entry on either lobby entry route',
  (Page) => {
    render(<Page />);
    expect(screen.getAllByRole('button', { name: 'Contact us' })).toHaveLength(
      1,
    );
  },
);
it.each([
  [true, false, 'Leave game', 'leave-room'],
  [false, false, 'Leave room', 'leave-room'],
  [true, true, 'Leave game', 'leave-watch-room'],
])(
  'restores the entry after leaving (playing %s, spectator %s)',
  (playing, spectator, button, event) => {
    mockGame = {
      ...mockGame,
      currentRoomId: 'room-1',
      gameStarted: playing,
      isSpectator: spectator,
    };
    const v = render(<Home />);
    expect(
      screen.queryByRole('button', { name: 'Contact us' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(mockEmit).toHaveBeenCalledWith(event, { roomId: 'room-1' });
    // The existing room/socket owner applies the successful leave response.
    mockGame = { ...mockGame, currentRoomId: null, gameStarted: false };
    v.rerender(<Home />);
    expect(
      screen.getByRole('button', { name: 'Contact us' }),
    ).toBeInTheDocument();
  },
);
