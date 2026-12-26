import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { Button } from '@/components/ui/Button';
import { ButtonSoundProvider } from '../ButtonSoundContext';

const mockPlayed: string[] = [];
let mockCreated = 0;
let mockAuth: { user: { profile: { sound: boolean } | null } | null; loading: boolean };

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioPlayer: () => {
    // The provider asks for forward first, then back.
    const name = mockCreated++ % 2 === 0 ? 'forward' : 'back';
    return { volume: 1, seekTo: async () => undefined, play: () => mockPlayed.push(name) };
  },
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

const press = async (button: React.ReactElement) => {
  let renderer!: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<ButtonSoundProvider>{button}</ButtonSoundProvider>);
  });
  await act(async () => { renderer.root.findByProps({ accessibilityRole: 'button' }).props.onPress?.(); });
  await act(async () => { renderer.unmount(); });
};

describe('button sounds', () => {
  beforeEach(() => {
    mockPlayed.length = 0;
    mockCreated = 0;
    mockAuth = { user: null, loading: false };
  });

  it('plays the sound of a button that goes on or back, and still runs its action', async () => {
    const onPress = jest.fn();
    await press(<Button onPress={onPress} sound="forward">次へ</Button>);
    await press(<Button onPress={onPress} sound="back">戻る</Button>);
    expect(mockPlayed).toEqual(['forward', 'back']);
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('keeps other buttons silent', async () => {
    const onPress = jest.fn();
    await press(<Button onPress={onPress}>シャッフル</Button>);
    expect(mockPlayed).toEqual([]);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is silent when the sound effects are off', async () => {
    mockAuth.user = { profile: { sound: false } };
    const onPress = jest.fn();
    await press(<Button onPress={onPress} sound="forward">次へ</Button>);
    expect(mockPlayed).toEqual([]);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('plays for a signed-in player whose sound effects are on', async () => {
    mockAuth.user = { profile: { sound: true } };
    await press(<Button onPress={jest.fn()} sound="back">戻る</Button>);
    expect(mockPlayed).toEqual(['back']);
  });

  it.each([
    ['the profile has not loaded', { user: { profile: null }, loading: false }],
    ['the session is still being restored', { user: null, loading: true }],
  ])('is silent while %s', async (_name, auth) => {
    mockAuth = auth;
    await press(<Button onPress={jest.fn()} sound="forward">次へ</Button>);
    expect(mockPlayed).toEqual([]);
  });
});
