import { ProfileApiError } from '@meitra/api-client/profile';
import { asSeatId } from '@meitra/contracts/ids';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { PlayerIdentity } from '@/components/game/PlayerIdentity';
import { TurnClock } from '@/components/game/TurnClock';
import { TitleBadge } from '@/components/titles/WornTitle';
import { bumpProfileRevision } from '@/lib/profile-revisions';
import { publicPlayerProfileApi } from '@/lib/public-player-profile-api';
import { flattenStyle } from '@/test-utils/flatten-style';
import type { MobilePlayer } from '@/types/game';

const mockAuth = { getAccessToken: async () => 'token' };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/public-player-profile-api', () => ({ publicPlayerProfileApi: { fetchProfile: jest.fn() } }));

const fetchProfile = publicPlayerProfileApi.fetchProfile as jest.Mock;
const player = (overrides: Partial<MobilePlayer> = {}): MobilePlayer => ({
  socketId: 'socket', seatId: asSeatId('seat'), userId: 'user', name: 'Alice', team: 0, handCount: 0,
  isAuthenticated: true, isCOM: false, ...overrides,
});
const seat = (overrides?: Partial<MobilePlayer>) => <PlayerIdentity avatarSize={40} player={player(overrides)} />;

interface Renderer {
  root: { findAllByProps: (props: Record<string, unknown>) => unknown[]; findAllByType: (type: unknown) => unknown[] };
  update: (element: React.ReactElement) => void;
  unmount: () => void;
}
let view: Renderer;
const shows = (title: string) => view.root.findAllByProps({ testID: `worn-title-${title}` }).length > 0;

beforeEach(async () => {
  fetchProfile.mockReset().mockResolvedValue({ wornTitle: { key: 'senryo', name: { ja: '千両役者', en: 'Senryo Star' } } });
  await act(async () => { view = TestRenderer.create(seat()) as unknown as Renderer; });
});
afterEach(async () => { await act(async () => view.unmount()); });

it('shows only the picture of the worn title, and still reads its name out', () => {
  const [badge] = view.root.findAllByProps({ testID: 'worn-title-senryo' }) as { props: { accessibilityLabel: string } }[];
  expect(badge.props.accessibilityLabel).toContain('千両役者');
  expect(view.root.findAllByProps({ children: '千両役者' })).toHaveLength(0);
});

it('lays the turn clock over the title, in the same place and size', async () => {
  await act(async () => { view.update(<PlayerIdentity avatarSize={40} isTurn player={player()} />); });
  const parent = (type: unknown) => (view.root.findAllByType(type)[0] as { parent: { props: { style?: unknown } } }).parent;
  const at = (type: unknown) => flattenStyle(parent(type).props.style as never) as { top: number; right: number; zIndex: number };
  const [title, clock] = [at(TitleBadge), at(TurnClock)];
  expect([clock.top, clock.right]).toEqual([title.top, title.right]);
  expect(clock.zIndex).toBeGreaterThan(title.zIndex);
  const size = (type: unknown) => (view.root.findAllByType(type)[0] as { props: { size: number } }).props.size;
  expect(size(TurnClock)).toBe(size(TitleBadge));
});

it('drops the title when a COM takes the seat over', async () => {
  await act(async () => { view.update(seat({ isCOM: true, userId: undefined, name: 'COM' })); });
  expect(shows('senryo')).toBe(false);
});

it('follows a change made during the match, for that player only', async () => {
  fetchProfile.mockResolvedValue({ wornTitle: { key: 'quartet', name: { ja: '四人衆', en: 'Table of Four' } } });
  await act(async () => { bumpProfileRevision('someone-else'); });
  expect(fetchProfile).toHaveBeenCalledTimes(1);
  await act(async () => { bumpProfileRevision('user'); });
  expect(shows('quartet')).toBe(true);
  expect(shows('senryo')).toBe(false);
});

it('keeps the title when reading it again fails, until the player is gone', async () => {
  fetchProfile.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { bumpProfileRevision('user'); });
  expect(fetchProfile).toHaveBeenCalledTimes(2);
  expect(shows('senryo')).toBe(true);
  fetchProfile.mockRejectedValueOnce(new ProfileApiError('gone', 404));
  await act(async () => { bumpProfileRevision('user'); });
  expect(shows('senryo')).toBe(false);
});

it('does not keep the last player\'s title when the next one cannot be read', async () => {
  fetchProfile.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { view.update(seat({ userId: 'next' })); });
  expect(shows('senryo')).toBe(false);
});

it('ignores a title this build does not know', async () => {
  fetchProfile.mockResolvedValue({ wornTitle: { key: 'a-title-from-the-future', name: { ja: '未来', en: 'Future' } } });
  await act(async () => { bumpProfileRevision('user'); });
  expect(view.root.findAllByProps({ numberOfLines: 1 }).length).toBeGreaterThan(0);
  expect(shows('a-title-from-the-future')).toBe(false);
});
