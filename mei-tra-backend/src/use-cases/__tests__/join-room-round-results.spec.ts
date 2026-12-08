import { JoinRoomUseCase } from '../join-room.use-case';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { RoomStatus } from '../../types/room.types';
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
        authenticatedUser: {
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
        },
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
