import { act, render, screen } from '@testing-library/react';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';
import { clearPlayerProfileCache } from '@/lib/utils/profileUtils';
import type { Player } from '@/types/game.types';

const mockAuth = { getAccessToken: jest.fn(async () => 'token') };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/api/public-player-profile', () => ({ publicPlayerProfileApi: { fetchProfile: jest.fn() } }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const fetchProfile = publicPlayerProfileApi.fetchProfile as jest.Mock;
const player = (overrides: Partial<Player> = {}) =>
  ({ seatId: 's', userId: 'u', name: 'Alice', isAuthenticated: true, isCOM: false, team: 0, handCount: 0, ...overrides }) as unknown as Player;
const show = async (element: React.ReactElement) => { await act(async () => { render(element); }); };

beforeEach(() => {
  clearPlayerProfileCache();
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle: 'senryo' });
});

it.each(['stacked', 'inline'] as const)('shows the worn title under the name in the %s seat', async (layout) => {
  await show(<PlayerAvatar player={player()} layout={layout} />);
  expect(screen.getByText('names.senryo')).toBeInTheDocument();
});

it('drops the title when a COM takes the seat over', async () => {
  let rerender!: (element: React.ReactElement) => void;
  await act(async () => { ({ rerender } = render(<PlayerAvatar player={player()} />)); });
  await act(async () => { rerender(<PlayerAvatar player={player({ isCOM: true, userId: undefined, name: 'COM' })} />); });
  expect(screen.queryByText('names.senryo')).not.toBeInTheDocument();
});

it.each([undefined, null, 'a-title-from-the-future'])('shows no title for %s', async (wornTitle) => {
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle });
  await show(<PlayerAvatar player={player()} />);
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(screen.queryByText(/^names\./)).not.toBeInTheDocument();
});
