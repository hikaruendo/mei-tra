import { Inject, Injectable } from '@nestjs/common';
import { Team } from '../types/game.types';
import { toRoomPlayer } from '../adapters/player-adapters';
import { Room, RoomPlayer } from '../types/room.types';
import { IComPlayerService } from './interfaces/com-player-service.interface';
import { GameStateService } from './game-state.service';
import { randomUUID } from 'crypto';
import { asSeatId } from '../types/identity.types';
import { RosterMembershipMutation } from '../types/room-membership.types';
import { stageRoomSeat } from '../domain/room-roster';
import { nextComName, numberComs } from '../domain/com/com-name';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { holdSeatFor, isLastPersonAtTable } from '../domain/absent-owner';
import type { VacantSeats } from '../types/vacant-seat.types';
import type { SeatId } from '../types/identity.types';

@Injectable()
export class ComSessionService {
  constructor(
    @Inject('IComPlayerService')
    private readonly comPlayerService: IComPlayerService,
  ) {}

  private createCOMPlaceholder(
    index: number | string,
    team: Team,
    name: string,
    hand: string[] = [],
    seatId = asSeatId(randomUUID()),
  ): RoomPlayer {
    const idStr = String(index);
    return toRoomPlayer({
      session: {
        socketId: `com-${idStr}`,
        seatId,
        name,
      },
      participantKey: `com-${idStr}-${seatId}`,
      gameplay: {
        seatId,
        name,
        isCOM: true,
        hand,
        team,
        isPasser: true,
        hasBroken: false,
        hasRequiredBroken: false,
      },
      isReady: false,
      isHost: false,
      joinedAt: new Date(),
    });
  }

  private createActiveCOMReplacement(
    index: number | string,
    sourcePlayer: Pick<RoomPlayer, 'seatId' | 'team'>,
    name: string,
  ): RoomPlayer {
    return this.createCOMPlaceholder(
      index,
      sourcePlayer.team,
      name,
      [],
      sourcePlayer.seatId,
    );
  }

  private cloneRoomPlayer(player: RoomPlayer): RoomPlayer {
    return {
      ...player,
      socketId: '',
      joinedAt: new Date(player.joinedAt),
    };
  }

  async initCOMPlaceholders(
    room: Room,
    gameState: GameStateService,
  ): Promise<void> {
    const capacity = room.settings?.maxPlayers ?? 4;
    const initialCount = room.players.length;
    const slotsToFill = capacity - initialCount;
    let rosterChanged = false;

    for (let i = 0; i < slotsToFill; i++) {
      const idx = initialCount + i;
      const team0Count = room.players.filter(
        (player) => player.team === 0,
      ).length;
      const team1Count = room.players.filter(
        (player) => player.team === 1,
      ).length;
      const team = (team0Count <= team1Count ? 0 : 1) as Team;
      const placeholder = this.createCOMPlaceholder(
        idx,
        team,
        nextComName(room.players),
      );
      stageRoomSeat(room, placeholder);
      rosterChanged = true;
    }

    if (rosterChanged) {
      await gameState.commitRosterTransition(room);
    }
  }

  async fillVacantSeatsWithCOM(
    room: Room,
    gameState: GameStateService,
  ): Promise<void> {
    numberComs(room.players);
    room.players.forEach((roomPlayer) => {
      if (!roomPlayer.isCOM) {
        return;
      }
      roomPlayer.isReady = true;
      stageRoomSeat(room, roomPlayer);
    });

    const maxPlayers = room.settings?.maxPlayers ?? 4;
    if (room.players.length >= maxPlayers) {
      await gameState.commitRosterTransition(room);
      return;
    }

    const comCount = maxPlayers - room.players.length;
    const existingTeam0Count = room.players.filter(
      (player) => player.team === 0,
    ).length;
    const team0Needed = Math.max(0, 2 - existingTeam0Count);
    const startingPlayerCount = room.players.length;

    for (let i = 0; i < comCount; i++) {
      const team = i < team0Needed ? (0 as Team) : (1 as Team);
      const comPlayer = this.comPlayerService.createComPlayer(
        startingPlayerCount + i,
        team,
      );
      const name = nextComName(room.players);
      const seatId = asSeatId(randomUUID());
      const roomComPlayer = toRoomPlayer({
        session: {
          socketId: `com-${startingPlayerCount + i}`,
          seatId,
          name,
        },
        participantKey: comPlayer.seatId,
        gameplay: {
          ...comPlayer,
          name,
          seatId,
        },
        isReady: true,
        isHost: false,
        joinedAt: new Date(),
      });

      stageRoomSeat(room, roomComPlayer);
    }

    await gameState.commitRosterTransition(room);
  }

  async convertPlayerToCOM(
    roomId: string,
    seatId: SeatId,
    room: Room,
    gameState: GameStateService,
    vacantSeats: VacantSeats,
    membershipMutation?: RosterMembershipMutation,
  ): Promise<boolean> {
    const playerIndex = room.players.findIndex(
      (player) => player.seatId === seatId,
    );
    if (playerIndex === -1) {
      return false;
    }

    const original = room.players[playerIndex];
    const comPlayer = this.createActiveCOMReplacement(
      `replacement-${playerIndex}`,
      original,
      nextComName(room.players.filter((player) => player.seatId !== seatId)),
    );
    comPlayer.isReady = !allowsRoomAction(room, 'lobby');
    if (
      allowsRoomAction(room, 'run-game') &&
      (membershipMutation?.type === 'complete-disconnect-timeout' ||
        isLastPersonAtTable(room.players, seatId))
    ) {
      holdSeatFor(comPlayer, original);
    }
    const snapshot = this.cloneRoomPlayer(original);
    stageRoomSeat(room, comPlayer);
    await gameState.commitRosterTransition(room, membershipMutation);
    if (allowsRoomAction(room, 'watch')) {
      vacantSeats[roomId] ??= {};
      vacantSeats[roomId][seatId] = { roomPlayer: snapshot };
    }
    return true;
  }
}
