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

  describe('broken and four-jack flags', () => {
    const seat = (id: string, extra: object = {}) => ({
      seatId: `seat-${id}`,
      userId: `user-${id}`,
      isCOM: false,
      hasBroken: false,
      hasRequiredBroken: false,
      ...extra,
    });
    const sockets: Record<string, { user: string; rooms: string[] }> = {
      a1: { user: 'user-a', rooms: ['room-1'] },
      aLobby: { user: 'user-a', rooms: [] },
      b1: { user: 'user-b', rooms: ['room-1'] },
      c1: { user: 'user-c', rooms: ['room-1'] },
    };
    const roster = [
      seat('a', { hasRequiredBroken: true }),
      seat('b', { hasBroken: true }),
      seat('c'),
      seat('d', { userId: undefined, isCOM: true, hasRequiredBroken: true }),
    ];

    /** Every payload each socket receives, resolved like Socket.IO rooms. */
    function receivedBy(events: GatewayEvent[]) {
      const { gateway } = createGateway();
      const rooms = new Map<string, Set<string>>();
      const join = (room: string, id: string) =>
        rooms.set(room, (rooms.get(room) ?? new Set()).add(id));
      const received: Record<string, unknown[]> = {};
      for (const [id, { user, rooms: joined }] of Object.entries(sockets)) {
        [id, userRoomName(user), ...joined].forEach((room) => join(room, id));
        received[id] = [];
      }
      const target = (room: string, except: string[]) => ({
        emit: (_event: string, payload: unknown) =>
          rooms.get(room)?.forEach((id) => {
            if (!except.includes(id)) received[id].push(payload);
          }),
        except: (ids: string | string[]) =>
          target(
            room,
            [ids].flat().flatMap((id) => [...(rooms.get(id) ?? [])]),
          ),
      });
      gateway.server = {
        to: (room: string) => target(room, []),
        sockets: {
          adapter: { rooms },
          sockets: new Map(
            Object.entries(sockets).map(([id, { user }]) => [
              id,
              { data: { user: { id: user } } },
            ]),
          ),
        },
      };
      gateway.dispatchEvents(events);
      return received;
    }

    it('does not tell a player who is already back about their own disconnect', () => {
      const payload = { seatId: 'seat-a', playerName: 'A', roomId: 'room-1' };
      expect(
        receivedBy([
          {
            scope: 'room',
            roomId: 'room-1',
            excludeUserId: 'user-a',
            event: 'player-disconnected',
            payload,
          },
        ]),
      ).toEqual({ a1: [], aLobby: [], b1: [payload], c1: [payload] });
    });

    const flaggedSeats = (players: unknown) =>
      (players as ReturnType<typeof seat>[])
        .filter((player) => player.hasBroken || player.hasRequiredBroken)
        .map((player) => player.seatId);

    it.each([
      ['update-players', roster, (payload: never) => [payload]],
      [
        'broken',
        { nextSeatId: 'seat-a', players: roster },
        (payload: { players: unknown }) => [payload.players],
      ],
      [
        'room-sync',
        { room: { id: 'room-1', players: roster }, players: roster },
        (payload: { players: unknown; room: { players: unknown } }) => [
          payload.players,
          payload.room.players,
        ],
      ],
    ])(
      'sends each person in the room only their own flag in %s',
      (event, payload, rostersOf) => {
        const received = receivedBy([
          { scope: 'room', roomId: 'room-1', event, payload },
        ]);
        const seen = (id: string) =>
          received[id].map((entry) =>
            (rostersOf as (value: unknown) => unknown[])(entry).map(
              flaggedSeats,
            ),
          );
        const copies = rostersOf(payload as never).length;

        expect(seen('a1')).toEqual([Array(copies).fill(['seat-a'])]);
        expect(seen('b1')).toEqual([Array(copies).fill(['seat-b'])]);
        expect(seen('c1')).toEqual([Array(copies).fill([])]);
        expect(received.aLobby).toEqual([]);
      },
    );

    it('sends an own copy only to that person inside the room', () => {
      const received = receivedBy([
        {
          scope: 'room',
          roomId: 'room-1',
          event: 'play-setup-complete',
          payload: { negriCard: 'hidden' },
          ownCopy: { userId: 'user-a', payload: { negriCard: '6♥' } },
        },
      ]);

      expect(received).toEqual({
        a1: [{ negriCard: '6♥' }],
        aLobby: [],
        b1: [{ negriCard: 'hidden' }],
        c1: [{ negriCard: 'hidden' }],
      });
    });

    it('keeps an excluded socket out even when it owns a flag', () => {
      const received = receivedBy([
        {
          scope: 'room',
          roomId: 'room-1',
          excludeSocketId: 'a1',
          event: 'update-players',
          payload: roster,
        },
      ]);

      expect(received.a1).toEqual([]);
      expect(received.b1).toHaveLength(1);
      expect(received.c1.map(flaggedSeats)).toEqual([[]]);
    });

    it('hides the flags of other seats from a roster sent to one socket', () => {
      const send = (socketId: string) =>
        receivedBy([
          {
            scope: 'socket',
            socketId,
            event: 'update-players',
            payload: roster,
          },
        ])[socketId].map(flaggedSeats);

      expect(send('a1')).toEqual([['seat-a']]);
      expect(send('c1')).toEqual([[]]);
    });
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
