import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Switch } from 'react-native';
import { GameLogLearningSettings } from '../GameLogLearningSettings';

const mockUpdate = jest.fn();
const mockRefresh = jest.fn();
const mockProfile: { gameLogLearningEnabled?: boolean } = {};
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({
  user: { id: 'viewer', profile: mockProfile }, getAccessToken: async () => 'token', refreshProfile: mockRefresh,
}) }));
jest.mock('@/lib/profile-api', () => ({ updateProfile: (...args: unknown[]) => mockUpdate(...args) }));

type Renderer = { root: { findByType: (type: unknown) => { props: { value: boolean; onValueChange: (value: boolean) => Promise<void> } } }; unmount: () => void };
beforeEach(() => { jest.clearAllMocks(); delete mockProfile.gameLogLearningEnabled; });
it('defaults on, persists OFF and restores the refreshed explicit opt-out', async () => {
  mockUpdate.mockResolvedValue({});
  mockRefresh.mockImplementation(async () => { mockProfile.gameLogLearningEnabled = false; });
  let renderer!: Renderer;
  await act(async () => { renderer = TestRenderer.create(<GameLogLearningSettings />) as unknown as Renderer; });
  expect(renderer.root.findByType(Switch).props.value).toBe(true);
  await act(async () => { await renderer.root.findByType(Switch).props.onValueChange(false); });
  expect(mockUpdate).toHaveBeenCalledWith('viewer', 'token', { preferences: { gameLogLearningEnabled: false } });
  expect(renderer.root.findByType(Switch).props.value).toBe(false);
  await act(async () => renderer.unmount());
});
it('keeps the saved preference if the API update fails', async () => {
  mockProfile.gameLogLearningEnabled = false;
  mockUpdate.mockRejectedValue(new Error('Save failed'));
  let renderer!: Renderer;
  await act(async () => { renderer = TestRenderer.create(<GameLogLearningSettings />) as unknown as Renderer; });
  await act(async () => { await renderer.root.findByType(Switch).props.onValueChange(true); });
  expect(renderer.root.findByType(Switch).props.value).toBe(false);
  expect(mockRefresh).not.toHaveBeenCalled();
  await act(async () => renderer.unmount());
});
