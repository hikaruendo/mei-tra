import { JoinRoomUseCase } from '../join-room.use-case';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { RoomStatus } from '../../types/room.types';
import type { AuthenticatedUser } from '../../types/user.types';
import { asSeatId } from '../../types/identity.types';
import type { RoundSettlement } from '@contracts/game';

const settlement: RoundSettlement = {
  roundNumber: 1,
  kind: 'play',
  declaringTeam: 0,
  declaredPairs: 6,
  playedFieldsWon: 3,
  awardedUnplayedFields: 0,
  wonFields: 3,
  calculatedPoints: -3,
  awardedTeam: 1,
  pointsAwarded: 3,
};

const authenticatedUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.test',
  isAnonymous: false,
  profile: {
    id: 'user-1',
    username: 'player',
    displayName: 'Player',
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSeenAt: new Date(),
    gamesPlayed: 0,
    gamesWon: 0,
    totalScore: 0,
    preferences: {
      notifications: true,
      sound: false,
      theme: 'dark',
      fontSize: 'standard',
    },
  },
};

describe('JoinRoomUseCase round-end recovery', () => {
  it.each(['normal', 'pro'] as const)(
    'includes the saved round settlement when joining a %s confirmation screen',
    async (gameMode) => {
      const seatId = asSeatId('seat-1');
      const players = [
        {
          seatId,
          userId: 'user-1',
          name: 'Player',
          team: 0,
          hand: [],
          isCOM: false,
        },
      ];
      const state = {
        matchId: 'match-1',
        gamePhase: 'round-end',
        currentSeatId: seatId,
        players,
        blowState: {
          currentHighestDeclaration: null,
          declarations: [],
          currentBlowIndex: 0,
        },
        playState: { fields: [] },
        teamScores: { 0: { play: 0, total: 0 }, 1: { play: 3, total: 3 } },
        roundSettlement: settlement,
      };
      const room = {
        id: 'room-1',
        hostSeatId: seatId,
        status: RoomStatus.PLAYING,
        players,
        settings: { gameMode, pointsToWin: 50 },
      };
      const roomService = {
        joinRoom: jest.fn().mockResolvedValue(true),
        getRoom: jest.fn().mockResolvedValue(room),
        listRooms: jest.fn().mockResolvedValue([room]),
        getRoomGameState: jest
          .fn()
          .mockResolvedValue({ getState: () => state }),
      } as unknown as IRoomService;
      const response = await new JoinRoomUseCase(roomService).execute({
        socketId: 'new-socket',
        targetRoomId: room.id,
        authenticatedUser,
      });
      expect(response.success).toBe(true);
      expect(response.data?.resumeGame?.gameState).toMatchObject({
        matchId: 'match-1',
        gamePhase: 'round-end',
        roundSettlement: settlement,
        teamScores: state.teamScores,
      });
    },
  );
});

describe('JoinRoomUseCase joining during play', () => {
  const join = async () => {
    const player = (id: string, userId: string) => ({
      seatId: asSeatId(id),
      userId,
      name: id,
      team: 0,
      hand: [],
      isCOM: false,
    });
    const players = [player('seat-1', 'user-1'), player('seat-2', 'user-2')];
    const state = {
      matchId: 'match-1',
      gamePhase: 'play',
      currentSeatId: asSeatId('seat-2'),
      players,
      blowState: {
        currentHighestDeclaration: { seatId: asSeatId('seat-2') },
        declarations: [],
        currentBlowIndex: 0,
      },
      playState: {
        fields: [],
        negriCard: 'Q♠',
        revealedHands: { 'seat-2': ['K♠'] },
        openDeclared: true,
        openResolved: true,
      },
      teamScores: { 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } },
    };
    const room = {
      id: 'room-1',
      hostSeatId: asSeatId('seat-1'),
      status: RoomStatus.PLAYING,
      players,
      settings: { gameMode: 'pro', pointsToWin: 5 },
    };
    const response = await new JoinRoomUseCase({
      joinRoom: jest.fn().mockResolvedValue(true),
      getRoom: jest.fn().mockResolvedValue(room),
      listRooms: jest.fn().mockResolvedValue([room]),
      getRoomGameState: jest.fn().mockResolvedValue({ getState: () => state }),
    } as unknown as IRoomService).execute({
      socketId: 'new-socket',
      targetRoomId: room.id,
      authenticatedUser,
    });
    return response.data?.resumeGame?.gameState;
  };

  it('includes hands that are already open', async () => {
    expect(await join()).toMatchObject({
      revealedHands: { 'seat-2': ['K♠'] },
      openDeclared: true,
      openResolved: true,
    });
  });
});

describe('JoinRoomUseCase refused while a disconnected player may still return', () => {
  const refuse = async (
    seats: { isCOM: boolean; userId?: string }[],
    disconnected?: string,
  ) => {
    const room = {
      id: 'room-1',
      status: RoomStatus.PLAYING,
      players: seats.map((seat, index) => ({
        ...seat,
        seatId: asSeatId(`seat-${index}`),
      })),
    };
    const response = await new JoinRoomUseCase({
      joinRoom: jest.fn().mockResolvedValue(false),
      getRoom: jest.fn().mockResolvedValue(room),
      getRoomGameState: jest.fn().mockResolvedValue({
        getPlayerConnectionState: (seatId: string) => ({
          socketId: seatId === disconnected ? '' : `socket-${seatId}`,
        }),
      }),
    } as unknown as IRoomService).execute({
      socketId: 'new-socket',
      targetRoomId: room.id,
      authenticatedUser,
    });
    return response.errorMessage;
  };
  const human = { isCOM: false, userId: 'a' };
  const waiting =
    'Only the disconnected player can return to this seat for the first 2 minutes';

  it('says who may return', async () => {
    expect(await refuse([human, human], 'seat-1')).toBe(waiting);
  });

  it('keeps the general message otherwise', async () => {
    expect(await refuse([human, human])).toBe('Failed to join room');
    // Another seat was open, so the wait is not why the join failed.
    expect(await refuse([human, human, { isCOM: true }], 'seat-1')).toBe(
      'Failed to join room',
    );
  });
});
