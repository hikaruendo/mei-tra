import { lastNumberedCom } from '../domain/com/com-name';
import { Injectable } from '@nestjs/common';
import { Team } from '../types/game.types';
import { Room, RoomPlayer } from '../types/room.types';
import { GameStateService } from './game-state.service';
import type {
  VacantSeats,
  VacantSeatSnapshot,
} from '../types/vacant-seat.types';
import { SessionUser } from '../types/session.types';
import { randomUUID } from 'crypto';
import { asSeatId } from '../types/identity.types';
import type { SeatId } from '../types/identity.types';
import { RosterMembershipMutation } from '../types/room-membership.types';
import { stageRoomSeat } from '../domain/room-roster';
import { allowsRoomAction } from '../domain/room-lifecycle';
import { isSeatOpenToAnyone } from '../domain/absent-owner';

interface JoinRoomParams {
  roomId: string;
  room: Room;
  gameState: GameStateService;
  user: SessionUser;
  vacantSeats: VacantSeats;
}

type RestoredSeatData = VacantSeatSnapshot;

@Injectable()
export class RoomJoinService {
  async joinRoom({
    roomId,
    room,
    gameState,
    user,
    vacantSeats,
  }: JoinRoomParams): Promise<boolean> {
    if (!allowsRoomAction(room, 'reconnect')) return false;
    const state = gameState.getState();

    const existingPlayer = this.findExistingRoomPlayer(room.players, user);
    if (existingPlayer) {
      const statePlayer = state.players.find(
        (player) => player.seatId === existingPlayer.seatId,
      );
      const isWaitingRoom = allowsRoomAction(room, 'lobby');
      if (!statePlayer && !isWaitingRoom) {
        return false;
      }

      const reclaimingVacantSeatId = Object.entries(
        vacantSeats[roomId] ?? {},
      ).find(([seatId, seatData]) => {
        if (seatId !== existingPlayer.seatId) {
          return false;
        }
        return user.userId
          ? seatData.roomPlayer.userId === user.userId
          : seatData.roomPlayer.seatId === user.seatId;
      })?.[0];
      const reclaimingCOMSeat = Boolean(
        existingPlayer.isCOM &&
          ((user.userId && existingPlayer.userId === user.userId) ||
            reclaimingVacantSeatId !== undefined),
      );
      const updatedPlayer: RoomPlayer = {
        ...existingPlayer,
        ...user,
        seatId: existingPlayer.seatId,
        participantKey:
          user.userId ?? existingPlayer.participantKey ?? user.seatId,
        userId: user.userId ?? existingPlayer.userId,
        isAuthenticated: user.isAuthenticated ?? existingPlayer.isAuthenticated,
        isHost: room.hostSeatId === existingPlayer.seatId,
        isCOM: reclaimingCOMSeat ? false : existingPlayer.isCOM,
      };
      stageRoomSeat(room, updatedPlayer);

      await gameState.commitRosterTransition(
        room,
        this.buildMembershipClaim(user),
      );
      if (reclaimingVacantSeatId !== undefined) {
        delete vacantSeats[roomId][asSeatId(reclaimingVacantSeatId)];
        if (Object.keys(vacantSeats[roomId] ?? {}).length === 0) {
          delete vacantSeats[roomId];
        }
      }
      return true;
    }

    if (!allowsRoomAction(room, 'join')) return false;

    if (this.countActualPlayers(room.players) >= room.settings.maxPlayers) {
      return false;
    }

    const roomVacant = vacantSeats[roomId] || {};
    const vacantEntries = Object.entries(roomVacant);
    let assignedIndex = -1;
    let claimedVacancySeatId: SeatId | null = null;
    let team: Team = 0;
    let replacingComSeatId: SeatId | null = null;
    let restoredSeatData: RestoredSeatData | null = null;

    const matchingVacantEntry = vacantEntries.find(
      ([, seatData]) =>
        user.seatId != null && seatData.roomPlayer.seatId === user.seatId,
    );

    if (matchingVacantEntry) {
      const [vacantSeatId, seatData] = matchingVacantEntry;
      assignedIndex = this.resolveVacantSeatIndex(room, vacantSeatId);
      if (assignedIndex === -1) {
        return false;
      }
      const seatRoomPlayer = seatData.roomPlayer;

      team = seatRoomPlayer ? seatRoomPlayer.team : team;
      restoredSeatData = seatData;
      claimedVacancySeatId = asSeatId(vacantSeatId);
    } else {
      const availableVacantEntry = vacantEntries.find(([vacantSeatId]) => {
        const currentSeat = room.players.find(
          (player) => player.seatId === vacantSeatId,
        );
        return Boolean(currentSeat && !currentSeat.userId);
      });

      if (availableVacantEntry) {
        const [vacantSeatId, seatData] = availableVacantEntry;
        assignedIndex = this.resolveVacantSeatIndex(room, vacantSeatId);
        const seatRoomPlayer = seatData.roomPlayer;
        team = seatRoomPlayer.team;

        restoredSeatData = seatData;
        claimedVacancySeatId = asSeatId(vacantSeatId);
      }
    }

    if (assignedIndex === -1) {
      if (allowsRoomAction(room, 'run-game')) {
        const comIndex = room.players.findIndex((player) =>
          this.isReplaceableCOMSeat(player),
        );
        if (comIndex !== -1) {
          const comSeatId = room.players[comIndex].seatId;
          team = room.players[comIndex].team;
          replacingComSeatId = comSeatId;
          assignedIndex = comIndex;
        } else if (room.players.length >= room.settings.maxPlayers) {
          // Seats nobody owns go first, so an absent player keeps theirs longer.
          assignedIndex = room.players.findIndex((player) =>
            isSeatOpenToAnyone(player, room.players, (seatId) =>
              gameState.getPlayerConnectionState(seatId),
            ),
          );
          if (assignedIndex !== -1) {
            const { seatId } = room.players[assignedIndex];
            team = room.players[assignedIndex].team;
            // Forget the old owner's snapshot, which would match them to this seat.
            claimedVacancySeatId = seatId;
          }
        }
      }

      if (assignedIndex === -1 && replacingComSeatId === null) {
        const team0Count = room.players.filter(
          (player) => !player.isCOM && player.team === 0,
        ).length;
        const team1Count = room.players.filter(
          (player) => !player.isCOM && player.team === 1,
        ).length;
        team = (team0Count <= team1Count ? 0 : 1) as Team;
      }

      if (!replacingComSeatId && assignedIndex === -1) {
        const waitingComs = room.players.filter(
          (player) => this.isReplaceableCOMSeat(player) && !player.isReady,
        );
        const waitingComIndex = room.players.findIndex(
          (player) => player === lastNumberedCom(waitingComs),
        );
        if (waitingComIndex !== -1) {
          replacingComSeatId = room.players[waitingComIndex].seatId;
          assignedIndex = waitingComIndex;
        }
      }
    }

    if (
      assignedIndex === -1 &&
      room.players.length >= room.settings.maxPlayers
    ) {
      return false;
    }

    const seatRoomSnapshot = restoredSeatData?.roomPlayer;

    if (assignedIndex !== -1) {
      replacingComSeatId = room.players[assignedIndex]?.seatId ?? null;
    }

    const currentSeatRoomPlayer =
      replacingComSeatId != null
        ? room.players.find((player) => player.seatId === replacingComSeatId)
        : assignedIndex !== -1
          ? room.players[assignedIndex]
          : undefined;
    const assignedSeatId = currentSeatRoomPlayer
      ? currentSeatRoomPlayer.seatId
      : seatRoomSnapshot
        ? seatRoomSnapshot.seatId
        : asSeatId(randomUUID());
    const player: RoomPlayer = {
      ...(seatRoomSnapshot ?? {}),
      ...user,
      socketId: user.socketId,
      seatId: assignedSeatId,
      participantKey: user.userId ?? user.seatId ?? assignedSeatId,
      team: currentSeatRoomPlayer?.team ?? team,
      hand: [],
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
      isReady:
        currentSeatRoomPlayer?.isReady ?? seatRoomSnapshot?.isReady ?? false,
      isHost: room.hostSeatId === assignedSeatId,
      isCOM: false,
      joinedAt: seatRoomSnapshot?.joinedAt
        ? new Date(seatRoomSnapshot.joinedAt)
        : new Date(),
    };

    stageRoomSeat(room, player);
    await gameState.commitRosterTransition(
      room,
      this.buildMembershipClaim(user),
    );
    if (claimedVacancySeatId) {
      delete roomVacant[claimedVacancySeatId];
      if (Object.keys(roomVacant).length === 0) delete vacantSeats[roomId];
    }
    return true;
  }

  private countActualPlayers(players: RoomPlayer[]): number {
    return players.filter((player) => !player.isCOM).length;
  }

  private resolveVacantSeatIndex(room: Room, vacantSeatId: string): number {
    return room.players.findIndex((player) => player.seatId === vacantSeatId);
  }

  private buildMembershipClaim(
    user: SessionUser,
  ): RosterMembershipMutation | undefined {
    return user.userId
      ? {
          type: 'claim',
          userId: user.userId,
          transitionId: randomUUID(),
        }
      : undefined;
  }

  private findExistingRoomPlayer(
    players: RoomPlayer[],
    user: SessionUser,
  ): RoomPlayer | undefined {
    if (user.userId) {
      const playerByUserId = players.find(
        (player) => player.userId === user.userId,
      );
      if (playerByUserId) {
        return playerByUserId;
      }
    }

    return players.find((player) => player.seatId === user.seatId);
  }

  private isReplaceableCOMSeat(player: RoomPlayer): boolean {
    return player.isCOM === true && !player.userId;
  }
}
