import { ProfileApiError } from '@meitra/api-client/profile';
import { PLAYER_TITLES, type PlayerTitleKey, type PlayerTitlesDto } from '@meitra/contracts/titles';
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { NewTitles } from '../NewTitles';
import { PlayerTitlesCard } from '../PlayerTitlesCard';
import { usePlayerTitles } from '@/hooks/usePlayerTitles';
import { playerTitlesApi } from '@/lib/player-titles-api';

const mockAuth = { user: { id: 'me', isAnonymous: false }, getAccessToken: async () => 'token' };
const mockGame = { announceProfileUpdate: jest.fn() };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/context/GameContext', () => ({ useGame: () => mockGame }));
jest.mock('@/hooks/useButtonSound', () => ({ useButtonSound: () => jest.fn() }));
jest.mock('@/lib/player-titles-api', () => ({
  playerTitlesApi: { fetchTitles: jest.fn(), wear: jest.fn(), markSeen: jest.fn() },
}));

const api = playerTitlesApi as jest.Mocked<typeof playerTitlesApi>;
const titles = (earned: PlayerTitleKey[], worn: PlayerTitleKey | null = null, fresh: PlayerTitleKey[] = []): PlayerTitlesDto => ({
  worn,
  titles: PLAYER_TITLES.map(({ key, target }) => ({
    key,
    target,
    progress: earned.includes(key) ? target : Math.min(68, target - 1),
    earned: earned.includes(key),
    isNew: fresh.includes(key),
  })),
});

type Node = { props: Record<string, unknown>; children: (Node | string)[] };
interface Renderer {
  root: { findAllByProps: (props: Record<string, unknown>) => Node[]; findAllByType: (type: unknown) => Node[] };
  toJSON: () => unknown;
  update: (element: React.ReactElement) => void;
  unmount: () => void;
}
const textOf = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(textOf).join(' '));

let view: Renderer;
const show = async (element: React.ReactElement) => {
  await act(async () => { view = TestRenderer.create(element) as unknown as Renderer; });
};
const item = (testID: string) => view.root.findAllByProps({ testID })[0];
const press = async (testID: string) => {
  await act(async () => { (item(testID).props.onPress as () => void)(); });
};
const allText = () => view.root.findAllByType(Text).map(textOf).join(' ');

function Result({ loadKey }: { loadKey: string | null }) {
  return <NewTitles state={usePlayerTitles(loadKey)} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: 'me', isAnonymous: false };
  api.wear.mockResolvedValue();
  api.markSeen.mockResolvedValue();
});
afterEach(async () => { await act(async () => view.unmount()); });

describe('PlayerTitlesCard', () => {
  it('lists every title, with how far the unearned ones are', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut'], 'debut'));
    await show(<PlayerTitlesCard />);
    for (const { key } of PLAYER_TITLES) expect(item(`title-${key}`)).toBeTruthy();
    expect(textOf(item('title-debut'))).toContain('付けています');
    expect(textOf(item('title-tateyakusha'))).toContain('あと132局');
    expect(textOf(item('title-manryo'))).toContain('あと9,932局');
    expect(item('title-tateyakusha').props.disabled).toBe(true);
  });

  it('wears a title and takes it off, and tells the table each time', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    await show(<PlayerTitlesCard />);
    await press('title-debut');
    expect(api.wear).toHaveBeenLastCalledWith('debut', 'token');
    expect(textOf(item('title-debut'))).toContain('付けています');
    await press('title-debut');
    expect(api.wear).toHaveBeenLastCalledWith(null, 'token');
    expect(textOf(item('title-debut'))).toContain('もらいました');
    expect(mockGame.announceProfileUpdate).toHaveBeenCalledTimes(2);
  });

  it('does not announce at the next result what the list already showed', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'quartet'], null, ['debut', 'quartet']));
    await show(<PlayerTitlesCard />);
    expect(api.markSeen).toHaveBeenCalledTimes(1);
    expect(api.markSeen).toHaveBeenCalledWith(['debut', 'quartet'], 'token');
  });

  it('keeps the worn title when the change fails', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    api.wear.mockRejectedValue(new Error('offline'));
    await show(<PlayerTitlesCard />);
    await press('title-debut');
    expect(allText()).toContain('称号を変えられませんでした');
    expect(textOf(item('title-debut'))).toContain('もらいました');
    expect(mockGame.announceProfileUpdate).not.toHaveBeenCalled();
  });

  it('shows nothing while the server has titles switched off', async () => {
    api.fetchTitles.mockRejectedValue(new ProfileApiError('off', 404));
    await show(<PlayerTitlesCard />);
    expect(view.toJSON()).toBeNull();
  });
});

describe('NewTitles', () => {
  it('announces only the new titles, once, and lets the player wear one', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'quartet'], null, ['quartet']));
    await show(<Result loadKey="1" />);
    expect(allText()).toContain('四人衆');
    expect(allText()).not.toContain('初舞台');
    expect(api.markSeen).toHaveBeenCalledWith(['quartet'], 'token');
    await press('wear-quartet');
    expect(api.wear).toHaveBeenCalledWith('quartet', 'token');
    expect(allText()).toContain('付けています');
    expect(api.markSeen).toHaveBeenCalledTimes(1);
  });

  it('asks again for the result of a rematch', async () => {
    api.fetchTitles.mockResolvedValueOnce(titles(['debut'], null, ['debut']));
    await show(<Result loadKey="1" />);
    expect(allText()).toContain('初舞台');
    await act(async () => { view.update(<Result loadKey={null} />); });
    expect(view.toJSON()).toBeNull();
    api.fetchTitles.mockResolvedValueOnce(titles(['debut']));
    await act(async () => { view.update(<Result loadKey="2" />); });
    expect(api.fetchTitles).toHaveBeenCalledTimes(2);
    expect(view.toJSON()).toBeNull();
  });

  it('asks nothing for a guest', async () => {
    mockAuth.user = { id: 'me', isAnonymous: true };
    await show(<Result loadKey="1" />);
    expect(api.fetchTitles).not.toHaveBeenCalled();
  });
});
