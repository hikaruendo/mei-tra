import { GameGateway } from '../game.gateway';
import type { Socket } from 'socket.io';

describe('rematch spectator recovery effects', () => {
  const createGateway = () => {
    const Constructor = GameGateway as unknown as new (
      ...args: object[]
    ) => GameGateway;
    const gateway = new Constructor(...Array.from({ length: 64 }, () => ({})));
    const sendRoomBackToLobby = jest.fn().mockResolvedValue(undefined);
    Object.assign(gateway, {
      playerRooms: new Map(),
      activityTracker: { recordActivity: jest.fn() },
      spectatorGatewayEffectsService: {
        rejectAction: jest.fn(() => false),
        isSpectatorSocket: jest.fn(() => false),
        sendRoomBackToLobby,
      },
      rejectInactiveMutatingAction: jest.fn().mockResolvedValue(false),
      resolveClientRoomSeatId: jest.fn().mockResolvedValue('host'),
      roomGameActionQueueService: {
        run: async (_id: string, action: () => Promise<unknown>) => action(),
      },
      prepareRematchUseCase: {
        execute: jest.fn().mockResolvedValue({
          success: true,
          room: { id: 'room', status: 'waiting' },
        }),
      },
      roomUpdateGatewayEffectsService: {
        buildRoomEvents: jest.fn().mockResolvedValue([]),
      },
      roomService: { listRooms: jest.fn().mockResolvedValue([]) },
      dispatchEvents: jest.fn(),
      emitRoomsListToAll: jest.fn(),
      watchRoomUseCase: {
        execute: jest.fn().mockResolvedValue({
          success: false,
          error: 'Game is not active',
          returnToLobby: true,
        }),
      },
      server: {},
    });
    const emit = jest.fn();
    return {
      gateway,
      sendRoomBackToLobby,
      emit,
      client: { id: 'observer', emit } as unknown as Socket,
    };
  };
  it('releases live spectators when the host prepares a rematch', async () => {
    const { gateway, sendRoomBackToLobby, client } = createGateway();
    expect(
      (await gateway.handlePrepareRematch(client, { roomId: 'room' })).success,
    ).toBe(true);
    expect(sendRoomBackToLobby).toHaveBeenCalledWith(gateway.server, 'room', {
      reason: 'rematch-preparation',
    });
  });
  it('clears an offline spectator recovery when waiting-room watching is rejected', async () => {
    const { gateway, client, emit } = createGateway();
    expect(
      (await gateway.handleWatchRoom(client, { roomId: 'room' })).success,
    ).toBe(false);
    expect(emit).toHaveBeenCalledWith('back-to-lobby', {
      reason: 'rematch-preparation',
    });
  });
});
