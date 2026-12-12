import { act, renderHook, waitFor } from '@testing-library/react';
import { useSocket } from '../../hooks/useSocket';

type FakeSocket = {
  connected: boolean;
  active: boolean;
  io: { on: jest.Mock; off: jest.Mock };
  on: jest.Mock;
  off: jest.Mock;
  connect: jest.Mock;
};

const makeSocket = (): FakeSocket => ({
  connected: true,
  active: true,
  io: { on: jest.fn(), off: jest.fn() },
  on: jest.fn(),
  off: jest.fn(),
  connect: jest.fn(),
});

let sharedSocket: FakeSocket | null = null;

jest.mock('../../app/socket', () => ({
  getExistingSocket: () => sharedSocket,
  getSocket: () => sharedSocket,
  setSocketAuthTokenProvider: jest.fn(),
}));

const getAccessToken = jest.fn(async () => 'token');
let authState: { user: { id: string } | null; loading: boolean };

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ ...authState, getAccessToken }),
}));

describe('useSocket after sign-out', () => {
  beforeEach(() => {
    authState = { user: { id: 'user-1' }, loading: false };
  });

  it('stops handing out the dropped socket after sign-out and picks up the new one after signing in again', async () => {
    const firstSocket = makeSocket();
    sharedSocket = firstSocket;
    const { result, rerender } = renderHook(() => useSocket());

    await waitFor(() => expect(result.current.socket).toBe(firstSocket));
    expect(result.current.isConnected).toBe(true);

    // AuthContext drops the shared socket and clears the user on sign-out.
    sharedSocket = null;
    authState = { user: null, loading: false };
    rerender();

    await waitFor(() => expect(result.current.socket).toBeNull());
    expect(result.current.isConnected).toBe(false);
    expect(result.current.isConnecting).toBe(false);

    const secondSocket = makeSocket();
    sharedSocket = secondSocket;
    authState = { user: { id: 'user-2' }, loading: false };
    await act(async () => {
      rerender();
    });

    await waitFor(() => expect(result.current.socket).toBe(secondSocket));
    expect(result.current.isConnected).toBe(true);
  });
});
