import { recordDecision } from '../domain/game-decision';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ChomboResolvedPayload } from '@contracts/game';
import { asSeatId } from '../types/identity.types';
import { IRoomService } from '../services/interfaces/room-service.interface';
import {
  IReportChomboUseCase,
  ReportChomboRequest,
  ReportChomboResponse,
} from './interfaces/report-chombo.use-case.interface';
import { resolvePlayerByActorId } from './helpers/player-resolution.helper';
import { completeRoundAfterChombo } from './helpers/round-completion.helper';
import { findChomboReportedByCom } from '../domain/chombo-candidates';
import type { ChomboViolation, DomainPlayer } from '../types/game.types';
import type { Room } from '../types/room.types';
import type { GameStateService } from '../services/game-state.service';
import type { IChomboService } from '../services/interfaces/chombo-service.interface';
import type { IGameEventLogService } from '../services/interfaces/game-event-log.service.interface';

@Injectable()
export class ReportChomboUseCase implements IReportChomboUseCase {
  constructor(
    @Inject('IRoomService') private readonly roomService: IRoomService,
    @Inject('IChomboService') private readonly chomboService: IChomboService,
    @Optional()
    @Inject('IGameEventLogService')
    private readonly gameEventLogService?: IGameEventLogService,
  ) {}

  async execute(request: ReportChomboRequest): Promise<ReportChomboResponse> {
    const room = await this.roomService.getRoom(request.roomId);
    if (room?.settings.gameMode !== 'pro') {
      return {
        success: false,
        error: 'Chombo reports are only available in pro mode',
      };
    }

    const roomGameState = await this.roomService.getRoomGameState(
      request.roomId,
    );
    const state = roomGameState.getState();
    if (state.gamePhase !== 'play' || !state.playState || state.gameOver) {
      return {
        success: false,
        error: 'Chombo reports are only available during play',
      };
    }
    if (state.playState.chomboRoundNumber !== state.roundNumber) {
      return { success: false, error: 'Chombo reporting window has ended' };
    }

    const reporter = resolvePlayerByActorId(roomGameState, request.actorId);
    const violator = state.players.find(
      (player) => player.seatId === request.violatorSeatId,
    );
    if (!reporter || !violator) {
      return { success: false, error: 'Player not found in game state' };
    }
    if (reporter.isCOM) {
      return { success: false, error: 'COM cannot report chombos' };
    }
    if (reporter.team === violator.team) {
      return { success: false, error: 'You can only report the opposing team' };
    }

    return this.settleReport(
      request.roomId,
      room,
      roomGameState,
      reporter,
      violator,
      request.violationType,
    );
  }

  async executeForCom(
    roomId: string,
    actionStartedAt: number,
  ): Promise<ReportChomboResponse | null> {
    const room = await this.roomService.getRoom(roomId);
    if (room?.settings.gameMode !== 'pro') return null;
    const roomGameState = await this.roomService.getRoomGameState(roomId);
    const state = roomGameState.getState();
    if (
      state.gamePhase !== 'play' ||
      state.gameOver ||
      state.playState?.chomboRoundNumber !== state.roundNumber
    ) {
      return null;
    }

    const report = findChomboReportedByCom(state, actionStartedAt);
    const reporter = state.players.find(
      (player) => player.seatId === report?.reporterSeatId,
    );
    const violator = state.players.find(
      (player) => player.seatId === report?.violatorSeatId,
    );
    if (!report || !reporter || !violator) return null;

    const before = structuredClone(state);
    try {
      return await this.settleReport(
        roomId,
        room,
        roomGameState,
        reporter,
        violator,
        report.violationType,
      );
    } catch (error) {
      // The round is already closed in memory. Go back to play, because no
      // client was told and nobody is going to retry this report.
      try {
        await roomGameState.loadState(roomId);
      } catch {
        // Written back directly: no phase transition leads out of a round end
        // into play, and this one never happened for anyone else.
        Object.assign(roomGameState.getState(), before, {
          roundSettlement: before.roundSettlement ?? null,
        });
      }
      throw error;
    }
  }

  private async settleReport(
    roomId: string,
    room: Room,
    roomGameState: GameStateService,
    reporter: DomainPlayer,
    violator: DomainPlayer,
    violationType: ChomboViolation['type'],
  ): Promise<ReportChomboResponse> {
    const state = roomGameState.getState();
    const persistedViolation = this.chomboService.resolveReport(
      state.playState?.chomboViolations ?? [],
      asSeatId(reporter.seatId),
      asSeatId(violator.seatId),
      violationType,
    );
    const isCorrect = Boolean(persistedViolation);
    recordDecision(state, reporter, { kind: 'chombo-report' });
    const awardedTeam = isCorrect ? reporter.team : violator.team;

    await this.gameEventLogService?.log({
      roomId,
      actionType: 'chombo_reported',
      actorSeatId: asSeatId(reporter.seatId),
      state,
      actionData: {
        violatorSeatId: violator.seatId,
        violationType,
        isCorrect,
        awardedTeam,
      },
    });

    const payload: ChomboResolvedPayload = {
      violatorSeatId: asSeatId(violator.seatId),
      reporterSeatId: asSeatId(reporter.seatId),
      violationType,
      isCorrect,
      awardedTeam,
      scores: state.teamScores,
      scorePending: true,
    };
    // 指摘の判定を保存し、ホストの確認まで得点反映を保留する。
    const completion = await completeRoundAfterChombo(
      {
        roomId,
        roomGameState,
        state,
        room,
        gameEventLogService: this.gameEventLogService,
      },
      {
        roundNumber: state.roundNumber,
        kind: isCorrect ? 'chombo-correct' : 'chombo-incorrect',
        awardedTeam,
        pointsAwarded: 5,
        scorePending: true,
        chomboReport: {
          reporterName: reporter.name,
          violatorName: violator.name,
          reporterSeatId: payload.reporterSeatId,
          violatorSeatId: payload.violatorSeatId,
          violationType: payload.violationType,
        },
      },
    );

    return {
      success: true,
      events: [
        {
          scope: 'room',
          roomId,
          event: 'chombo-resolved',
          payload,
        },
        ...completion.events,
      ],
      delayedEvents: completion.delayedEvents,
      gameOver: completion.gameOver,
      roundStoppedEarly: true,
    };
  }
}
