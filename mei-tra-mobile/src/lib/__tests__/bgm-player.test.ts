import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import { BgmPlayer } from '../bgm-player';

interface MockPlayer {
  loop: boolean;
  volume: number;
  play: jest.Mock;
  pause: jest.Mock;
  remove: jest.Mock;
  setPlaybackRate: jest.Mock;
}
const mockPlayers: MockPlayer[] = [];
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(async () => undefined),
  createAudioPlayer: jest.fn(() => {
    const player = { loop: false, volume: 1, play: jest.fn(), pause: jest.fn(), remove: jest.fn(), setPlaybackRate: jest.fn() };
    mockPlayers.push(player);
    return player;
  }),
}));

let bgm: BgmPlayer;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPlayers.length = 0;
  bgm = new BgmPlayer();
});
afterEach(() => {
  bgm.release();
  jest.useRealTimers();
});

it('fades a looping track in, without interrupting other apps', async () => {
  await bgm.play('home');
  expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({
    interruptionMode: 'mixWithOthers', playsInSilentMode: false,
  }));
  const [home] = mockPlayers;
  expect(home.loop).toBe(true);
  expect(home.play).toHaveBeenCalledTimes(1);
  expect(home.volume).toBe(0);
  jest.runAllTimers();
  expect(home.volume).toBeCloseTo(0.45);
  expect(jest.getTimerCount()).toBe(0);
});

it('crossfades to the next track and reuses a player on return', async () => {
  await bgm.play('home');
  jest.runAllTimers();
  await bgm.play('lobby');
  jest.runAllTimers();
  const [home, lobby] = mockPlayers;
  expect(home.volume).toBe(0);
  expect(home.pause).toHaveBeenCalledTimes(1);
  expect(lobby.volume).toBeCloseTo(0.4);
  await bgm.play('home');
  jest.runAllTimers();
  expect(createAudioPlayer).toHaveBeenCalledTimes(2);
  expect(home.play).toHaveBeenCalledTimes(2);
  expect(lobby.pause).toHaveBeenCalledTimes(1);
});

it('pauses a track that is replaced before its fade begins', async () => {
  await bgm.play('lobby');
  await bgm.play('match');
  jest.runAllTimers();
  const [lobby, match] = mockPlayers;
  expect(lobby.pause).toHaveBeenCalled();
  expect(lobby.volume).toBe(0);
  expect(match.volume).toBeCloseTo(0.3);
});

it('starts only the last track when the screen changes before audio is ready', async () => {
  await Promise.all([bgm.play('home'), bgm.play('lobby'), bgm.play('match')]);
  jest.runAllTimers();
  expect(mockPlayers).toHaveLength(1);
  expect(mockPlayers[0].volume).toBeCloseTo(0.3);
});

it('does not start a track that was stopped before audio is ready', async () => {
  const starting = bgm.play('home');
  bgm.stop();
  await starting;
  expect(mockPlayers).toHaveLength(0);
});

it('goes silent on null and pauses at once on stop', async () => {
  await bgm.play('home');
  jest.runAllTimers();
  await bgm.play(null);
  jest.runAllTimers();
  expect(mockPlayers[0].volume).toBe(0);
  expect(mockPlayers[0].pause).toHaveBeenCalledTimes(1);
  await bgm.play('home');
  jest.advanceTimersByTime(100);
  bgm.stop();
  expect(mockPlayers[0].volume).toBe(0);
  expect(mockPlayers[0].pause).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
});

it('survives an audio failure', async () => {
  jest.mocked(createAudioPlayer).mockImplementationOnce(() => { throw new Error('no audio'); });
  await expect(bgm.play('home')).resolves.toBeUndefined();
  jest.runAllTimers();
});

it('eases into a new tempo without restarting the track, and back', async () => {
  await bgm.play('match');
  jest.runAllTimers();
  await bgm.play('match', 1.08);
  const [match] = mockPlayers;
  jest.advanceTimersByTime(500);
  expect(match.setPlaybackRate).toHaveBeenLastCalledWith(1.02, 'high');
  jest.runAllTimers();
  expect(match.setPlaybackRate).toHaveBeenLastCalledWith(1.08, 'high');
  expect(match.setPlaybackRate).toHaveBeenCalledTimes(4);
  expect(match.pause).not.toHaveBeenCalled();
  expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  await bgm.play('match', 1);
  jest.runAllTimers();
  expect(match.setPlaybackRate).toHaveBeenLastCalledWith(1, 'high');
  expect(jest.getTimerCount()).toBe(0);
});

it('starts a track at the tempo it is asked for', async () => {
  await bgm.play('match', 1.08);
  expect(mockPlayers[0].setPlaybackRate).toHaveBeenLastCalledWith(1.08, 'high');
});
