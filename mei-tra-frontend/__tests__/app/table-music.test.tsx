import { render } from '@testing-library/react';
import Home from '@/app/[locale]/page';

const mockUseBgmTable = jest.fn();
let mockGame: Record<string, unknown>;

jest.mock('@/contexts/BgmContext', () => ({ useBgmTable: (table: unknown) => mockUseBgmTable(table) }));
jest.mock('@/hooks/useGame', () => ({ useGame: () => mockGame }));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, loading: true }) }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/components/layout/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/layout/Footer', () => ({ Footer: () => null }));
jest.mock('@/components/game/GameTable', () => ({ GameTable: () => null }));
jest.mock('@/components/game/PreGameTable', () => ({ PreGameTable: () => null }));
jest.mock('@/components/game/GameResultExperience', () => ({ GameResultExperience: () => null }));
jest.mock('@/components/room/RoomList', () => ({ RoomList: () => null }));
jest.mock('@/components/landing/LandingPage', () => ({ LandingPage: () => null }));
jest.mock('@/components/auth/ProtectedRoute', () => ({ ProtectedRoute: () => null }));
jest.mock('@/components/auth/AuthModal', () => ({ AuthModal: () => null }));
jest.mock('@/components/auth/GuestSignInModal', () => ({ GuestSignInModal: () => null }));
jest.mock('@/components/auth/UpgradeAccountModal', () => ({ UpgradeAccountModal: () => null }));

it.each([
  ['waiting room', { gameStarted: false, gamePhase: null }, false],
  ['match', { gameStarted: true, gamePhase: 'play' }, true],
  // Pausing clears gameStarted, but the match goes on afterwards.
  ['paused match', { gameStarted: false, paused: true, gamePhase: 'play' }, true],
])('%s: playing', (_name, game, playing) => {
  mockGame = game;
  render(<Home />);
  expect(mockUseBgmTable).toHaveBeenLastCalledWith(expect.objectContaining({ playing }));
});
