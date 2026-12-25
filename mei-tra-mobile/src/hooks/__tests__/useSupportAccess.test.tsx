import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import type { SupportCapabilities } from '@meitra/contracts/support';
import { useSupportAccess } from '../useSupportAccess';
import { supportApi } from '@/lib/support-api';

let mockUser: { id: string } | null = { id: 'operator' };
const mockGetToken = jest.fn().mockResolvedValue('local-test');
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, getAccessToken: mockGetToken }) }));
jest.mock('@/lib/support-api', () => ({ supportApi: { capabilities: jest.fn() } }));
let mockFocus = 0;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => unknown) => jest.requireActual('react').useEffect(effect, [effect, mockFocus]),
}));
let access: ReturnType<typeof useSupportAccess>;
function Probe() { access = useSupportAccess(); return null; }
type Renderer = { update: (node: React.ReactElement) => void; unmount: () => void };
let view: Renderer;
afterEach(async () => { await act(async () => view?.unmount()); });
it('uses backend permission and immediately hides it on account switch', async () => {
  mockUser = { id: 'operator' };
  jest.mocked(supportApi.capabilities).mockResolvedValue({ available: true, operator: true });
  await act(async () => { view = TestRenderer.create(<Probe />) as unknown as Renderer; });
  expect(access!).toEqual({ available: true, operator: true, known: true });
  jest.mocked(supportApi.capabilities).mockReturnValue(new Promise(() => {}));
  mockUser = { id: 'player' };
  await act(async () => view.update(<Probe />));
  expect(access!).toEqual({ available: false, operator: false, known: false });
  mockUser = null;
  await act(async () => view.update(<Probe />));
  expect(access!).toEqual({ available: false, operator: false, known: false });
});
it('ignores permission responses for an old account', async () => {
  let finish!: (value: SupportCapabilities) => void;
  mockUser = { id: 'old-operator' };
  jest.mocked(supportApi.capabilities).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(async () => { view = TestRenderer.create(<Probe />) as unknown as Renderer; });
  mockUser = { id: 'player' };
  jest.mocked(supportApi.capabilities).mockResolvedValue({ available: true, operator: false });
  await act(async () => view.update(<Probe />));
  await act(async () => finish({ available: true, operator: true }));
  expect(access!).toEqual({ available: true, operator: false, known: true });
});
it.each(['the screen', 'the app'])('checks again when %s comes back after a failed check', async (what) => {
  mockUser = { id: 'player' };
  let onAppState: ((state: string) => void) | undefined;
  const listen = jest.spyOn(AppState, 'addEventListener').mockImplementation((...args: unknown[]) => {
    onAppState = args[1] as typeof onAppState;
    return { remove: () => { onAppState = undefined; } } as never;
  });
  const capabilities = jest.mocked(supportApi.capabilities);
  capabilities.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ available: true, operator: false });
  const comeBack = () => act(async () => {
    if (what === 'the app') return onAppState?.('active');
    mockFocus += 1;
    view.update(<Probe />);
  });
  await act(async () => { view = TestRenderer.create(<Probe />) as unknown as Renderer; });
  expect(access!.known).toBe(false);
  await comeBack();
  expect(access!).toEqual({ available: true, operator: false, known: true });
  await comeBack();
  expect(capabilities).toHaveBeenCalledTimes(2);
  listen.mockRestore();
});
