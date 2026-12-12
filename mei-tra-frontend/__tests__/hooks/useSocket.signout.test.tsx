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

const makeSocket = (connected = true): FakeSocket => ({
  connected,
  active: connected,
  io: { on: jest.fn(), off: jest.fn() },
  on: jest.fn(),
  off: jest.fn(),
  connect: jest.fn(),
});

let sharedSocket: FakeSocket | null = null;

const mockGetSocket = jest.fn(() => sharedSocket);

jest.mock('../../app/socket', () => ({
  getExistingSocket: () => sharedSocket,
  getSocket: () => mockGetSocket(),
  setSocketAuthTokenProvider: jest.fn(),
  disconnectSocket: jest.fn(),
  reconnectSocket: jest.fn(),
}));

const getAccessToken = jest.fn<Promise<string | null>, []>(async () => 'token');
let authState: { user: { id: string } | null; loading: boolean };

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ ...authState, getAccessToken }),
}));

describe('useSocket after sign-out', () => {
  beforeEach(() => {
    authState = { user: { id: 'user-1' }, loading: false };
    sharedSocket = null;
    mockGetSocket.mockClear();
  });

  it('stops handing out the dropped socket after sign-out and picks up the new one after signing in again', async () => {
    const firstSocket = makeSocket();
    sharedSocket = firstSocket;
    const { result, rerender } = renderHook(() => useSocket());

    await waitFor(() => expect(result.current.socket).toBe(firstSocket));
    expect(result.current.isConnected).toBe(true);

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

  it('connects the next sign-in even when the user signed out before the first connect finished', async () => {
    const firstSocket = makeSocket(false);
    sharedSocket = firstSocket;
    const { result, rerender } = renderHook(() => useSocket());

    await waitFor(() => expect(firstSocket.connect).toHaveBeenCalledTimes(1));

    // The first socket never connected, so socket.io sends no disconnect event for it.
    sharedSocket = null;
    authState = { user: null, loading: false };
    rerender();
    await waitFor(() => expect(result.current.socket).toBeNull());

    const secondSocket = makeSocket(false);
    sharedSocket = secondSocket;
    authState = { user: { id: 'user-2' }, loading: false };
    await act(async () => {
      rerender();
    });

    await waitFor(() => expect(result.current.socket).toBe(secondSocket));
    expect(secondSocket.connect).toHaveBeenCalledTimes(1);
  });

  it('does not open a socket for a user who signed out while the token was still loading', async () => {
    let resolveToken: (token: string) => void = () => {};
    getAccessToken.mockImplementationOnce(
      () => new Promise<string>((resolve) => { resolveToken = resolve; }),
    );
    const { result, rerender } = renderHook(() => useSocket());
    await waitFor(() => expect(getAccessToken).toHaveBeenCalled());

    authState = { user: null, loading: false };
    rerender();

    await act(async () => {
      resolveToken('token-of-signed-out-user');
    });

    expect(mockGetSocket).not.toHaveBeenCalled();
    expect(result.current.socket).toBeNull();
  });
});
