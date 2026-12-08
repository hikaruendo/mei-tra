import { Logger } from '@nestjs/common';
import { IGameStateRepository } from '../repositories/interfaces/game-state.repository.interface';
import { GameState } from '../types/game.types';
import { RoomPlayer } from '../types/room.types';
import { RosterMembershipMutation } from '../types/room-membership.types';
import { GamePhaseService } from './game-phase.service';
import { normalizeGameStateIdentity } from '../adapters/game-state-identity';
import type { SeatId } from '../types/identity.types';

export class GameStateManager {
  constructor(
    private readonly repository: IGameStateRepository,
    private readonly logger: Logger,
    private readonly gamePhaseService: GamePhaseService,
  ) {}

  applyState(currentState: GameState, newState: Partial<GameState>): GameState {
    if (Object.prototype.hasOwnProperty.call(newState, 'gamePhase')) {
      this.gamePhaseService.assertTransition(
        currentState.gamePhase,
        newState.gamePhase ?? null,
      );
    }

    const nextState: GameState = {
      ...currentState,
      ...newState,
    };
    return normalizeGameStateIdentity(nextState);
  }

  async updateState(
    roomId: string | null,
    currentState: GameState,
    newState: Partial<GameState>,
  ): Promise<GameState> {
    const nextState = this.applyState(currentState, newState);

    if (roomId) {
      const persistencePatch: Partial<GameState> = { ...newState };
      if (
        currentState.matchId !== undefined &&
        !Object.prototype.hasOwnProperty.call(newState, 'matchId')
      ) {
        persistencePatch.matchId = currentState.matchId;
      }
      if (Object.prototype.hasOwnProperty.call(newState, 'currentSeatId')) {
        persistencePatch.currentSeatId = nextState.currentSeatId;
      }
      if (newState.players) {
        persistencePatch.players = nextState.players;
      }
      if (newState.blowState) {
        persistencePatch.blowState = nextState.blowState;
      }
      if (newState.playState) {
        persistencePatch.playState = nextState.playState;
      }
      if (
        Object.prototype.hasOwnProperty.call(
          newState,
          'pendingBrokenHandReveal',
        )
      ) {
        persistencePatch.pendingBrokenHandReveal =
          nextState.pendingBrokenHandReveal;
      }
      const persistedState = await this.repository.update(
        roomId,
        persistencePatch,
        currentState.version,
      );
      if (!persistedState) {
        throw new Error(`Game state not found for room ${roomId}`);
      }
      nextState.version = persistedState.version;
    }

    return nextState;
  }

  async loadState(
    roomId: string,
    initialState: GameState,
  ): Promise<GameState | null> {
    try {
      const persistedState = await this.repository.findByRoomId(roomId);
      if (persistedState) {
        return persistedState;
      }

      await this.repository.create(roomId, initialState);
      return null;
    } catch (error) {
      this.logger.error(`Failed to load game state for room ${roomId}`, error);
      throw error;
    }
  }

  async configureGameSettings(
    roomId: string | null,
    currentState: GameState,
    pointsToWin: number,
  ): Promise<GameState> {
    if (!roomId) {
      return { ...currentState, pointsToWin };
    }

    const persistedState = await this.repository.update(
      roomId,
      {
        pointsToWin,
        ...(currentState.matchId === undefined
          ? {}
          : { matchId: currentState.matchId }),
      },
      currentState.version,
    );
    if (!persistedState) {
      throw new Error(`Game state not found for room ${roomId}`);
    }
    return persistedState;
  }

  async saveState(roomId: string | null, state: GameState): Promise<GameState> {
    const normalizedState = normalizeGameStateIdentity(state);
    if (!roomId) {
      return normalizedState;
    }

    const persistedState = await this.repository.update(
      roomId,
      normalizedState,
      state.version,
    );
    if (!persistedState) {
      throw new Error(`Game state not found for room ${roomId}`);
    }
    return persistedState;
  }

  async persistRoster(
    roomId: string | null,
    roomPlayers: RoomPlayer[],
    state: GameState,
    hostSeatId?: SeatId,
    membershipMutation?: RosterMembershipMutation,
  ): Promise<GameState> {
    if (!roomId) {
      throw new Error('Cannot persist roster without a room ID');
    }

    const persistedState = await this.repository.persistRoomRoster(
      roomId,
      roomPlayers,
      state,
      hostSeatId,
      membershipMutation,
    );

    if (!persistedState) {
      throw new Error(`Game state not found for room ${roomId}`);
    }
    return persistedState;
  }

  async resetState(
    roomId: string | null,
    state: GameState,
  ): Promise<GameState | void> {
    if (!roomId) {
      return;
    }

    try {
      await this.repository.delete(roomId);
      return await this.repository.create(roomId, state);
    } catch (error) {
      this.logger.error('Failed to reset persisted state:', error);
    }
  }
}
