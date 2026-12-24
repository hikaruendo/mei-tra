import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { useSupportUpdates } from '../useSupportUpdates';

let mockUser = { id: 'viewer' };
let mockAvailable = true;
const mockToken = jest.fn();
const mockUpdates = jest.fn();
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, getAccessToken: mockToken }) }));
jest.mock('@/lib/support-api', () => ({ supportApi: { updates: (...args: unknown[]) => mockUpdates(...args) } }));
jest.mock('@/hooks/useSupportAccess', () => ({ useSupportAccess: () => ({ available: mockAvailable, operator: false }) }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => unknown) => jest.requireActual('react').useEffect(effect, [effect]),
}));

let support: ReturnType<typeof useSupportUpdates>;
function Probe() { support = useSupportUpdates(); return null; }
let view: { update: (node: React.ReactNode) => void; unmount: () => void };
const render = async () => {
  await act(async () => { view = TestRenderer.create(<Probe />) as unknown as typeof view; });
};
let onAppState: ((state: string) => void) | undefined;
const remove = jest.fn();
let listen: jest.SpyInstance;

beforeEach(() => {
  mockUser = { id: 'viewer' };
  mockAvailable = true;
  mockToken.mockReset().mockResolvedValue('session');
  mockUpdates.mockReset().mockResolvedValue({ count: 0 });
  remove.mockReset();
  listen = jest.spyOn(AppState, 'addEventListener').mockImplementation((...args: unknown[]) => {
    onAppState = args[1] as typeof onAppState;
    return { remove };
  });
});
afterEach(async () => {
  await act(async () => view?.unmount());
  listen.mockRestore();
});

it('reports news until the updated conversation is opened', async () => {
  mockUpdates.mockResolvedValueOnce({ count: 1 });
  await render();
  expect(support.hasUpdates).toBe(true);
  await act(async () => support.refresh());
  expect(support.hasUpdates).toBe(false);
});

it('asks nothing while the chat is off', async () => {
  mockAvailable = false;
  await render();
  expect(mockUpdates).not.toHaveBeenCalled();
  expect(support.hasUpdates).toBe(false);
});

it('does not carry news over to another account', async () => {
  mockUpdates.mockResolvedValueOnce({ count: 1 }).mockReturnValueOnce(new Promise(() => undefined));
  await render();
  mockUser = { id: 'another' };
  await act(async () => view.update(<Probe />));
  expect(support.hasUpdates).toBe(false);
});

it('checks again when the app comes back to the front', async () => {
  await render();
  mockUpdates.mockResolvedValueOnce({ count: 1 });
  await act(async () => onAppState?.('active'));
  expect(support.hasUpdates).toBe(true);
  await act(async () => view.unmount());
  expect(remove).toHaveBeenCalled();
});

it('keeps the newest count when an older count arrives late', async () => {
  let finishFirst: (value: { count: number }) => void = () => undefined;
  mockUpdates
    .mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve; }))
    .mockResolvedValueOnce({ count: 0 });
  await render();
  await act(async () => onAppState?.('active'));
  await act(async () => finishFirst({ count: 1 }));
  expect(support.hasUpdates).toBe(false);
});
