import type { Socket } from 'socket.io';
import { GameGateway } from '../game.gateway';

const GATEWAY_DEPENDENCY_SLOTS = 64;

function listRooms(): jest.Mock {
  const GatewayConstructor = GameGateway as unknown as new (
    ...dependencies: object[]
  ) => GameGateway;
  const gateway = new GatewayConstructor(
    ...Array.from({ length: GATEWAY_DEPENDENCY_SLOTS }, () => ({})),
  );
  Object.assign(gateway, {
    roomService: { listRooms: jest.fn().mockResolvedValue([]) },
    emitRoomsListToSocket: jest.fn(),
  });
  const emit = jest.fn();
  void gateway.handleListRooms({ emit } as unknown as Socket);
  return emit;
}

describe('GameGateway room options', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  afterEach(() => {
    process.env.COM_SEARCH_ENABLED = original;
  });

  it('offers only ふつう with the room list while the search switch is off', () => {
    delete process.env.COM_SEARCH_ENABLED;
    expect(listRooms()).toHaveBeenCalledWith('room-options', {
      comStrengths: ['normal'],
      comPersonalities: [],
    });
  });

  it('offers つよい with the room list while the search switch is on', () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    expect(listRooms()).toHaveBeenCalledWith('room-options', {
      comStrengths: ['normal', 'strong'],
      comPersonalities: ['bold', 'trump-saver', 'steady', 'whimsical'],
    });
  });
});
