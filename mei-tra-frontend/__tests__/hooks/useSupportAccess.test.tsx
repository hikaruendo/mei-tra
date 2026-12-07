import { act, renderHook, waitFor } from '@testing-library/react';
import type { SupportCapabilities } from '@contracts/support';
import { useSupportAccess } from '@/hooks/useSupportAccess';
import { supportApi } from '@/lib/api/support';

let mockUser: { id: string } | null;
const mockToken = jest.fn();
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, getAccessToken: mockToken }),
}));
jest.mock('@/lib/api/support', () => ({ supportApi: { capabilities: jest.fn() } }));
const capabilities = jest.mocked(supportApi.capabilities);
const denied = { available: false, operator: false };

beforeEach(() => {
  jest.resetAllMocks();
  mockUser = { id: 'operator' };
  mockToken.mockResolvedValue('session');
});

it('shows no access while permission is loading, then uses the backend result', async () => {
  capabilities.mockResolvedValue({ available: true, operator: true });
  const view = renderHook(() => useSupportAccess());
  expect(view.result.current).toEqual(denied);
  await waitFor(() => expect(view.result.current.operator).toBe(true));
});

it('clears operator access immediately when switching accounts and after sign-out', async () => {
  capabilities.mockResolvedValue({ available: true, operator: true });
  const view = renderHook(() => useSupportAccess());
  await waitFor(() => expect(view.result.current.operator).toBe(true));
  capabilities.mockReturnValue(new Promise(() => {}));
  mockUser = { id: 'another-user' };
  view.rerender();
  expect(view.result.current).toEqual(denied);
  mockUser = null;
  view.rerender();
  expect(view.result.current).toEqual(denied);
});

it('ignores an old account permission response that finishes after an account switch', async () => {
  let finish!: (value: SupportCapabilities) => void;
  capabilities.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const view = renderHook(() => useSupportAccess());
  await waitFor(() => expect(capabilities).toHaveBeenCalledTimes(1));
  capabilities.mockResolvedValue({ available: true, operator: false });
  mockUser = { id: 'regular-player' };
  view.rerender();
  await waitFor(() => expect(view.result.current.available).toBe(true));
  await act(async () => finish({ available: true, operator: true }));
  expect(view.result.current).toEqual({ available: true, operator: false });
});

it('keeps the operator entry hidden on a permission check failure', async () => {
  capabilities.mockRejectedValue(new Error('not authorized'));
  const view = renderHook(() => useSupportAccess());
  await waitFor(() => expect(capabilities).toHaveBeenCalledTimes(1));
  expect(view.result.current).toEqual(denied);
});
