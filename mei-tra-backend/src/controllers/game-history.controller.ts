import { buildGameHistoryHandSnapshots } from '../adapters/game-history-hand-snapshots';
import { allowsRoomAction } from '../domain/room-lifecycle';
import {
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { IRoomRepository } from '../repositories/interfaces/room.repository.interface';
import {
  GAME_HISTORY_ACTION_TYPES,
  GameHistoryActionType,
  GameHistoryEntry,
  GameHistoryQuery,
  GameHistoryReplayEvent,
  GameHistoryReplayView,
  GameHistorySummary,
  GameHistoryMatchAccess,
} from '../types/game-history.types';
import { Room } from '../types/room.types';
import { asSeatId, isUuid, type SeatId } from '../types/identity.types';
import type { GameParticipant } from '../types/game-participant.types';
import { AuthenticatedUser } from '../types/user.types';
import { IGetGameHistoryUseCase } from '../use-cases/interfaces/get-game-history.use-case.interface';
import { RoomMembershipService } from '../services/room-membership.service';
import { GameHistoryMembershipLogService } from '../services/game-history-membership-log.service';
import {
  matchHistoryWindow,
  withinMatchWindow,
} from '../domain/game-history-match-window';

type GameHistoryRequestQuery = Partial<
  Record<
    | 'actionType'
    | 'limit'
    | 'actorSeatId'
    | 'roundNumber'
    | 'since'
    | 'until'
    | 'matchId',
    string
  >
>;

interface RoomParticipantContext {
  participant: Pick<GameParticipant, 'seatId'> | null;
  playerNames: Record<string, string>;
  playerNamesByUserId: Record<string, string>;
  teamNames: Room['settings']['teamNames'];
}

/** Not a deleted account, which has no user id either. */
function isUnnumberedCom(participant: GameParticipant): boolean {
  return !participant.userId && participant.playerName === 'COM';
}

@Controller('game-history')
export class GameHistoryController {
  constructor(
    @Inject('IGetGameHistoryUseCase')
    private readonly getGameHistoryUseCase: IGetGameHistoryUseCase,
    @Inject('IRoomRepository')
    private readonly roomRepository: IRoomRepository,
    private readonly roomMembershipService: RoomMembershipService,
    private readonly gameHistoryMembershipLogService: GameHistoryMembershipLogService,
  ) {}

  @Get(':roomId/summary')
  @UseGuards(AuthGuard)
  async summarizeByRoomId(
    @Param('roomId') roomId: string,
    @Query() query: GameHistoryRequestQuery,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<GameHistorySummary> {
    const context = await this.getRoomParticipantContext(
      roomId,
      currentUser.id,
    );
    const { playerNames, playerNamesByUserId, teamNames } = context;
    const parsedQuery = this.parseQuery(query);
    const scope = await this.resolveMatchScope(
      roomId,
      currentUser.id,
      parsedQuery,
      context,
      { needsAccess: false },
    );
    const [summary, membershipEvents] = await Promise.all([
      this.getGameHistoryUseCase.summarize(roomId, parsedQuery, playerNames),
      this.roomMembershipService.listReplayEventsForRoom(roomId),
    ]);

    const summaryWithMembership =
      this.gameHistoryMembershipLogService.mergeSummary(
        summary,
        membershipEvents,
        scope.membershipQuery,
        playerNames,
        playerNamesByUserId,
      );

    return {
      ...summaryWithMembership,
      teamNames,
    };
  }

  @Get(':roomId/replay')
  @UseGuards(AuthGuard)
  async replayByRoomId(
    @Param('roomId') roomId: string,
    @Query() query: GameHistoryRequestQuery,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<GameHistoryReplayView> {
    const context = await this.getRoomParticipantContext(
      roomId,
      currentUser.id,
    );
    const { playerNames, playerNamesByUserId } = context;
    const parsedQuery = this.parseQuery(query);
    const scope = await this.resolveMatchScope(
      roomId,
      currentUser.id,
      parsedQuery,
      context,
    );
    const [replay, membershipEvents] = await Promise.all([
      this.getGameHistoryUseCase.replay(roomId, parsedQuery, playerNames),
      this.roomMembershipService.listReplayEventsForRoom(roomId),
    ]);
    const replayWithMembership =
      this.gameHistoryMembershipLogService.mergeReplay(
        replay,
        membershipEvents,
        scope.membershipQuery,
        playerNames,
        playerNamesByUserId,
      );
    return this.withViewerStartingHands(
      replayWithMembership,
      scope.viewerSeats,
      playerNames,
      scope.matchAccess,
    );
  }

  @Get(':roomId')
  @UseGuards(AuthGuard)
  async listByRoomId(
    @Param('roomId') roomId: string,
    @Query() query: GameHistoryRequestQuery,
    @CurrentUser() currentUser: AuthenticatedUser,
  ): Promise<GameHistoryEntry[]> {
    const context = await this.getRoomParticipantContext(
      roomId,
      currentUser.id,
    );
    const parsedQuery = this.parseQuery(query);
    const scope = await this.resolveMatchScope(
      roomId,
      currentUser.id,
      parsedQuery,
      context,
    );
    const history = await this.getGameHistoryUseCase.execute(
      roomId,
      parsedQuery,
    );
    return history.map((entry) =>
      this.withSanitizedActionData(
        entry,
        scope.viewerSeats.get(entry.gameStateId) ?? null,
      ),
    );
  }

  private async getRoomParticipantContext(
    roomId: string,
    userId: string,
  ): Promise<RoomParticipantContext> {
    const room = await this.roomRepository.findById(roomId);
    if (!room) {
      throw new NotFoundException('Room not found');
    }

    const gameParticipants =
      await this.roomRepository.findGameParticipants(roomId);
    const historicalParticipants = gameParticipants.filter(
      (participant) => participant.userId === userId,
    );
    const currentParticipants = room.players.filter(
      (player) => !player.isCOM && player.userId === userId,
    );
    const participants =
      historicalParticipants.length > 0
        ? historicalParticipants
        : currentParticipants;
    if (
      participants.length !== 1 &&
      !(
        participants.length === 0 &&
        allowsRoomAction(room, 'run-game') &&
        room.settings.allowSpectators
      )
    ) {
      throw new ForbiddenException('Cannot access another user game history');
    }

    // A match records every COM as 'COM', so take the name its seat still has.
    const comNames = new Map<string, string>(
      room.players
        .filter((player) => player.isCOM)
        .map((player) => [player.seatId, player.name]),
    );

    return {
      participant: participants[0] ?? null,
      playerNames: Object.fromEntries([
        ...room.players.map((player): [string, string] => [
          player.seatId,
          player.name,
        ]),
        ...gameParticipants.map((participant): [string, string] => [
          participant.seatId,
          (isUnnumberedCom(participant)
            ? comNames.get(participant.seatId)
            : undefined) ?? participant.playerName,
        ]),
      ]),
      playerNamesByUserId: Object.fromEntries([
        ...room.players.flatMap((player): [string, string][] =>
          !player.isCOM && player.userId ? [[player.userId, player.name]] : [],
        ),
        ...gameParticipants.flatMap((participant): [string, string][] =>
          participant.userId
            ? [[participant.userId, participant.playerName]]
            : [],
        ),
      ]),
      teamNames: room.settings.teamNames,
    };
  }

  /**
   * matchIdがあれば、本人の席と入退室ログの期間をその対局に合わせる。
   * 本人が参加した対局に加えて、部屋で進行中の対局は観戦者にも返す。観戦者には手札を返さない。
   * matchIdが無ければ、部屋全体を読む。
   */
  private async resolveMatchScope(
    roomId: string,
    userId: string,
    query: GameHistoryQuery,
    context: RoomParticipantContext,
    { needsAccess = true }: { needsAccess?: boolean } = {},
  ): Promise<{
    matchAccess: GameHistoryMatchAccess[];
    viewerSeats: ReadonlyMap<string, SeatId>;
    membershipQuery: GameHistoryQuery;
  }> {
    const matchAccess =
      context.participant && (needsAccess || query.matchId)
        ? await this.roomRepository.findHistoryMatchAccessByUser(roomId, userId)
        : [];
    if (!query.matchId) {
      return {
        matchAccess,
        viewerSeats: needsAccess
          ? await this.findViewerSeats(matchAccess, userId, context)
          : new Map(),
        membershipQuery: query,
      };
    }

    const access = matchAccess.find((match) => match.matchId === query.matchId);
    const readableMatches = access ? [access] : [];
    const [periods, viewerSeats] = await Promise.all([
      this.roomRepository.findMatchPeriodsByRoomId(roomId),
      needsAccess
        ? this.findViewerSeats(readableMatches, userId, context)
        : new Map<string, SeatId>(),
    ]);
    const isCurrentMatch = periods.some(
      (period) =>
        period.matchId === query.matchId && period.status === 'in_progress',
    );
    if (!access && !isCurrentMatch) {
      throw new ForbiddenException('Cannot access another user game history');
    }
    const window = matchHistoryWindow(periods, query.matchId);
    if (!window) {
      throw new NotFoundException('Match not found');
    }
    return {
      matchAccess: readableMatches,
      viewerSeats,
      membershipQuery: withinMatchWindow(query, window),
    };
  }

  /**
   * 同じ部屋でも対局ごとに座った席が違うことがあるので、席は対局ごとに引く。
   * 名簿の無い対局は、読む対局が1つのときだけ部屋の席で補う。
   */
  private async findViewerSeats(
    matches: GameHistoryMatchAccess[],
    userId: string,
    context: RoomParticipantContext,
  ): Promise<Map<string, SeatId>> {
    const fallback =
      matches.length === 1 ? (context.participant?.seatId ?? null) : null;
    const seats = await Promise.all(
      matches.map(async ({ matchId }) => ({
        matchId,
        seatId:
          (await this.roomRepository.findHistoryViewerSeatId(
            matchId,
            userId,
          )) ?? fallback,
      })),
    );
    return new Map(
      seats.flatMap(({ matchId, seatId }): [string, SeatId][] =>
        seatId ? [[matchId, seatId]] : [],
      ),
    );
  }

  private withViewerStartingHands(
    replay: GameHistoryReplayView,
    viewerSeats: ReadonlyMap<string, SeatId>,
    playerNames: Record<string, string>,
    matchAccess: GameHistoryMatchAccess[],
  ): GameHistoryReplayView {
    // 履歴DTOのgameStateIdは対局ID。部屋への参加だけで別の対局の手札を公開しない。
    const completedMatchIds = new Set(
      matchAccess
        .filter((match) => match.status === 'completed')
        .map((match) => match.matchId),
    );
    return {
      ...replay,
      rounds: replay.rounds.map((round) => {
        const seatByEntryId = new Map(
          round.entries.map((entry) => [
            entry.id,
            viewerSeats.get(entry.gameStateId) ?? null,
          ]),
        );
        return {
          ...round,
          viewerStartingHand:
            this.resolveViewerStartingHand(round.events, seatByEntryId) ?? [],
          handSnapshots:
            matchAccess.length > 0 &&
            process.env.GAME_HISTORY_ALL_HANDS_ENABLED !== 'false'
              ? buildGameHistoryHandSnapshots(
                  round.entries,
                  completedMatchIds,
                  playerNames,
                )
              : undefined,
          entries: round.entries.map((entry) =>
            this.withSanitizedActionData(
              entry,
              seatByEntryId.get(entry.id) ?? null,
            ),
          ),
          events: round.events.map((event) => ({
            ...event,
            actionData: this.sanitizeActionData(
              event.actionData,
              seatByEntryId.get(event.id) ?? null,
            ),
          })),
        };
      }),
    };
  }

  private resolveViewerStartingHand(
    events: GameHistoryReplayEvent[],
    seatByEntryId: ReadonlyMap<string, SeatId | null>,
  ): string[] | null {
    return events.reduce<string[] | null>((latestHand, event) => {
      return (
        this.extractViewerStartingHand(
          event.actionData,
          seatByEntryId.get(event.id) ?? null,
        ) ?? latestHand
      );
    }, null);
  }

  private withSanitizedActionData<
    TEntry extends { actionData: Record<string, unknown> },
  >(entry: TEntry, viewerSeatId: SeatId | null): TEntry {
    return {
      ...entry,
      actionData: this.sanitizeActionData(entry.actionData, viewerSeatId),
    };
  }

  private sanitizeActionData(
    actionData: Record<string, unknown>,
    viewerSeatId: SeatId | null,
  ): Record<string, unknown> {
    const safeActionData = { ...actionData };
    delete safeActionData.startingHandsBySeatId;
    delete safeActionData.viewerStartingHand;
    const viewerStartingHand = this.extractViewerStartingHand(
      actionData,
      viewerSeatId,
    );

    return viewerStartingHand
      ? { ...safeActionData, viewerStartingHand }
      : safeActionData;
  }

  private extractViewerStartingHand(
    actionData: Record<string, unknown>,
    viewerSeatId: SeatId | null,
  ): string[] | null {
    const handsBySeatId = actionData.startingHandsBySeatId;
    if (
      !handsBySeatId ||
      !viewerSeatId ||
      typeof handsBySeatId !== 'object' ||
      Array.isArray(handsBySeatId)
    ) {
      return null;
    }

    const hand = (handsBySeatId as Record<string, unknown>)[viewerSeatId];
    if (!Array.isArray(hand)) {
      return null;
    }

    return hand.filter((card): card is string => typeof card === 'string');
  }

  private parseQuery(query: GameHistoryRequestQuery): GameHistoryQuery {
    const actionType = this.parseActionType(query.actionType);
    const since = this.parseDate(query.since);
    const until = this.parseDate(query.until);
    const roundNumber = this.parseNumber(query.roundNumber);

    return {
      actionType,
      actorSeatId: this.parseSeatId(query.actorSeatId),
      roundNumber,
      limit: this.parseLimit(query.limit),
      since,
      until,
      matchId:
        query.matchId && isUuid(query.matchId) ? query.matchId : undefined,
    };
  }

  private parseLimit(value?: string): number | undefined {
    if (!value) {
      return undefined;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(1, parsed) : undefined;
  }

  private parseSeatId(value?: string): SeatId | undefined {
    return value && isUuid(value) ? asSeatId(value) : undefined;
  }

  private parseActionType(
    actionType?: string,
  ): GameHistoryActionType | undefined {
    return GAME_HISTORY_ACTION_TYPES.includes(
      actionType as GameHistoryActionType,
    )
      ? (actionType as GameHistoryActionType)
      : undefined;
  }

  private parseDate(value?: string): Date | undefined {
    if (!value) {
      return undefined;
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }

  private parseNumber(value?: string): number | undefined {
    if (!value) {
      return undefined;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
}
