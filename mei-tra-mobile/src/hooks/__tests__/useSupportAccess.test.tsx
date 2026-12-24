import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import type { SupportCapabilities } from '@meitra/contracts/support';
import { useSupportAccess } from '../useSupportAccess';
import { supportApi } from '@/lib/support-api';

let mockUser: { id: string } | null = { id: 'operator' };
const mockGetToken = jest.fn().mockResolvedValue('local-test');
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, getAccessToken: mockGetToken }) }));
jest.mock('@/lib/support-api', () => ({ supportApi: { capabilities: jest.fn() } }));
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
