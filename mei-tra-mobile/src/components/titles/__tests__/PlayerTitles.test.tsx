import { ProfileApiError } from '@meitra/api-client/profile';
import type { PlayerTitleDto, PlayerTitleKey, PlayerTitlesDto } from '@meitra/contracts/titles';
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { NewTitles } from '../NewTitles';
import { PlayerTitlesCard } from '../PlayerTitlesCard';
import { TitlePicker } from '../TitlePicker';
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
const TITLES: Pick<PlayerTitleDto, 'key' | 'name' | 'measure' | 'target'>[] = [
  { key: 'debut', name: { ja: '初舞台', en: 'First Stage' }, measure: 'matches', target: 1 },
  { key: 'kaomise', name: { ja: '顔見世', en: 'New Face' }, measure: 'matches', target: 10 },
  { key: 'hanamichi', name: { ja: '花道', en: 'Hanamichi' }, measure: 'matches', target: 50 },
  { key: 'tateyakusha', name: { ja: '立役者', en: 'Leading Actor' }, measure: 'matches', target: 200 },
  { key: 'manryo', name: { ja: '万両役者', en: 'Manryo Star' }, measure: 'matches', target: 10_000 },
  { key: 'quartet', name: { ja: '四人衆', en: 'Table of Four' }, measure: 'humanMatches', target: 1 },
];
const titles = (earned: PlayerTitleKey[], worn: PlayerTitleKey | null = null, fresh: PlayerTitleKey[] = []): PlayerTitlesDto => ({
  worn,
  titles: TITLES.map(({ key, target, ...title }) => ({
    ...title,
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

function Profile() {
  const state = usePlayerTitles('profile');
  return <><TitlePicker state={state} /><PlayerTitlesCard state={state} /></>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: 'me', isAnonymous: false };
  api.wear.mockResolvedValue();
  api.markSeen.mockResolvedValue();
});
afterEach(async () => { await act(async () => view.unmount()); });

describe('the profile screen', () => {
  it('lists every title, with how far the unearned ones are', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut'], 'debut'));
    await show(<Profile />);
    for (const { key } of TITLES) expect(item(`title-${key}`)).toBeTruthy();
    expect(textOf(item('title-debut'))).toContain('付けています');
    expect(textOf(item('title-tateyakusha'))).toContain('あと132局');
    expect(textOf(item('title-manryo'))).toContain('あと9,932局');
  });

  it('splits the list into matches played and people played with', async () => {
    api.fetchTitles.mockResolvedValue(titles([]));
    await show(<Profile />);
    expect(textOf(item('titles-matches'))).toMatch(/^対局数 .*初舞台.*万両役者/s);
    expect(textOf(item('titles-matches'))).not.toContain('四人衆');
    expect(textOf(item('titles-people'))).toMatch(/^一緒に遊んだ人 .*四人衆/s);
    expect(textOf(item('titles-people'))).not.toContain('初舞台');
  });

  it('wears a title and takes it off, and tells the table each time', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    await show(<Profile />);
    await press('pick-title-debut');
    expect(api.wear).toHaveBeenLastCalledWith('debut', 'token');
    expect(item('pick-title-debut').props.accessibilityState).toMatchObject({ checked: true });
    expect(textOf(item('title-debut'))).toContain('付けています');
    await press('pick-title-none');
    expect(api.wear).toHaveBeenLastCalledWith(null, 'token');
    expect(textOf(item('title-debut'))).toContain('もらいました');
    expect(mockGame.announceProfileUpdate).toHaveBeenCalledTimes(2);
  });

  it('offers only earned titles, and says so before the first one', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    await show(<Profile />);
    expect(item('pick-title-none')).toBeTruthy();
    expect(item('pick-title-debut')).toBeTruthy();
    expect(item('pick-title-kaomise')).toBeUndefined();
    await act(async () => view.unmount());
    api.fetchTitles.mockResolvedValue(titles([]));
    await show(<Profile />);
    expect(item('pick-title-none')).toBeUndefined();
    expect(allText()).toContain('称号をもらうと、ここで');
  });

  it('does not announce at the next result what the list already showed', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'quartet'], null, ['debut', 'quartet']));
    await show(<Profile />);
    expect(api.markSeen).toHaveBeenCalledTimes(1);
    expect(api.markSeen).toHaveBeenCalledWith(['debut', 'quartet'], 'token');
  });

  it('keeps the worn title when the change fails', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    api.wear.mockRejectedValue(new Error('offline'));
    await show(<Profile />);
    await press('pick-title-debut');
    expect(allText()).toContain('称号を変えられませんでした');
    expect(textOf(item('title-debut'))).toContain('もらいました');
    expect(mockGame.announceProfileUpdate).not.toHaveBeenCalled();
  });

  it('shows nothing while the server has titles switched off', async () => {
    api.fetchTitles.mockRejectedValue(new ProfileApiError('off', 404));
    await show(<Profile />);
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
