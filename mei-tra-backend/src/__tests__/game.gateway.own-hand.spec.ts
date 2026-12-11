import { GAME_PROTOCOL_VERSION } from '@contracts/socket';
import { GameGateway, userRoomName } from '../game.gateway';
import type { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';
import { CLIENT_OUTDATED_MESSAGE } from '../socket/client-protocol';

type GatewayInternals = {
  dispatchEvents: (events: GatewayEvent[]) => void;
  setAuthenticatedUser: (client: unknown, user: { id: string }) => void;
  server: unknown;
  queueSpectatorSnapshot: jest.Mock;
  afterInit: GameGateway['afterInit'];
};

function createGateway() {
  const Constructor = GameGateway as unknown as new (
    ...args: object[]
  ) => GameGateway;
  const gateway = new Constructor(
    ...Array.from({ length: 64 }, () => ({})),
  ) as unknown as GatewayInternals;
  const sent: Array<{ to: string; event: string; payload: unknown }> = [];
  gateway.server = {
    to: jest.fn((target: string) => ({
      emit: (event: string, payload: unknown) =>
        sent.push({ to: target, event, payload }),
      except: () => ({
        emit: (event: string, payload: unknown) =>
          sent.push({ to: target, event, payload }),
      }),
    })),
    emit: jest.fn(),
  };
  gateway.queueSpectatorSnapshot = jest.fn();
  return { gateway, sent };
}

function createClient(rooms: string[] = []) {
  const joined = new Set(rooms);
  return {
    data: {} as { user?: { id: string } },
    rooms: joined,
    join: jest.fn((room: string) => joined.add(room)),
    leave: jest.fn((room: string) => joined.delete(room)),
  };
}

describe('GameGateway own-hand delivery', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('broadcasts room events once and sends a hand only to its user room', () => {
    const { gateway, sent } = createGateway();

    gateway.dispatchEvents([
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'update-players',
        payload: [{ seatId: 'seat-a', handCount: 2 }],
      },
      {
        scope: 'user',
        userId: 'user-a',
        roomId: 'room-1',
        event: 'hand-updated',
        payload: { roomId: 'room-1', seatId: 'seat-a', hand: ['A♠', 'K♦'] },
      },
    ]);

    expect(sent).toEqual([
      {
        to: 'room-1',
        event: 'update-players',
        payload: [{ seatId: 'seat-a', handCount: 2 }],
      },
      {
        to: userRoomName('user-a'),
        event: 'hand-updated',
        payload: { roomId: 'room-1', seatId: 'seat-a', hand: ['A♠', 'K♦'] },
      },
    ]);
  });

  it('drops a delayed hand of the previous match when a new game starts', () => {
    jest.useFakeTimers();
    const { gateway, sent } = createGateway();

    gateway.dispatchEvents([
      {
        scope: 'user',
        userId: 'user-a',
        roomId: 'room-1',
        event: 'hand-updated',
        payload: { roomId: 'room-1', seatId: 'seat-a', hand: ['A♠'] },
        delayMs: 3000,
      },
    ]);
    gateway.dispatchEvents([
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'game-started',
        payload: {},
      },
    ]);
    jest.advanceTimersByTime(3000);

    expect(sent.map((entry) => entry.event)).toEqual(['game-started']);
  });

  it('moves a socket to the user room of whoever it is authenticated as', () => {
    const { gateway } = createGateway();
    const client = createClient();

    gateway.setAuthenticatedUser(client, { id: 'user-a' });
    expect([...client.rooms]).toEqual([userRoomName('user-a')]);

    gateway.setAuthenticatedUser(client, { id: 'user-a' });
    expect(client.join).toHaveBeenCalledTimes(1);

    gateway.setAuthenticatedUser(client, { id: 'user-b' });
    expect(client.leave).toHaveBeenCalledWith(userRoomName('user-a'));
    expect([...client.rooms]).toEqual([userRoomName('user-b')]);
    expect(client.data.user?.id).toBe('user-b');
  });

  it('refuses a client that does not announce the current protocol', () => {
    const { gateway } = createGateway();
    let middleware:
      | ((
          socket: { handshake: { auth: unknown } },
          next: (error?: Error) => void,
        ) => void)
      | undefined;
    gateway.afterInit({
      use: (fn: typeof middleware) => {
        middleware = fn;
      },
    } as never);

    const outdated = jest.fn();
    middleware!({ handshake: { auth: { token: 't' } } }, outdated);
    expect(outdated).toHaveBeenCalledWith(
      expect.objectContaining({ message: CLIENT_OUTDATED_MESSAGE }),
    );

    const current = jest.fn();
    middleware!(
      {
        handshake: {
          auth: { token: 't', clientProtocol: GAME_PROTOCOL_VERSION },
        },
      },
      current,
    );
    expect(current).toHaveBeenCalledWith();

    process.env.OUTDATED_CLIENT_REJECTION_ENABLED = 'false';
    try {
      const switchedOff = jest.fn();
      middleware!({ handshake: { auth: { token: 't' } } }, switchedOff);
      expect(switchedOff).toHaveBeenCalledWith();
    } finally {
      delete process.env.OUTDATED_CLIENT_REJECTION_ENABLED;
    }
  });

  it.each([
    ['hand-updated', { roomId: 'room-1', seatId: 'seat-a', hand: ['A♠'] }],
    [
      'reveal-agari',
      {
        roomId: 'room-1',
        agari: 'A♠',
        message: 'Select a card from your hand as Negri',
        seatId: 'seat-a',
      },
    ],
  ])(
    'drops a delayed %s when its seat has changed hands meanwhile',
    async (eventName, payload) => {
      jest.useFakeTimers();
      const { gateway, sent } = createGateway();
      let owner = { seatId: 'seat-a', userId: 'user-a', isCOM: false };
      (gateway as unknown as { roomService: object }).roomService = {
        getRoomGameState: jest.fn(async () => ({
          getTransportPlayers: () => [owner],
        })),
        getRoom: jest.fn(async () => ({ players: [] })),
      };
      const delayedHand: GatewayEvent = {
        scope: 'user',
        userId: 'user-a',
        roomId: 'room-1',
        event: eventName,
        payload,
        delayMs: 3000,
      };

      gateway.dispatchEvents([delayedHand]);
      await jest.advanceTimersByTimeAsync(3000);
      expect(sent.map((entry) => entry.to)).toEqual([userRoomName('user-a')]);

      owner = { seatId: 'seat-a', userId: 'user-a', isCOM: true };
      gateway.dispatchEvents([delayedHand]);
      await jest.advanceTimersByTimeAsync(3000);
      expect(sent).toHaveLength(1);
    },
  );

  it('takes a refused account out of its user room', async () => {
    const { gateway } = createGateway();
    const client = createClient();
    gateway.setAuthenticatedUser(client, { id: 'user-a' });
    const internals = gateway as unknown as {
      accountActionGateService: object;
      rejectInactiveMutatingAction: (
        client: unknown,
        action: string,
      ) => Promise<boolean>;
    };
    internals.accountActionGateService = {
      ensureActiveSocketActor: jest.fn(async () => ({
        allowed: false,
        errorMessage: 'inactive',
      })),
    };
    Object.assign(client, { emit: jest.fn() });

    await expect(
      internals.rejectInactiveMutatingAction(client, 'play-card'),
    ).resolves.toBe(true);
    expect(client.rooms.has(userRoomName('user-a'))).toBe(false);
  });
});
