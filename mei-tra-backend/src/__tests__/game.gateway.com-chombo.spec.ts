import type { Socket } from 'socket.io';
import { GameGateway } from '../game.gateway';
import { GameStateService } from '../services/game-state.service';
import { RoomGameActionQueueService } from '../services/room-game-action-queue.service';
import { asSeatId } from '../types/identity.types';
import type { CompletedField, DomainPlayer } from '../types/game.types';
import type { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';
import { createGame } from '../use-cases/__tests__/chombo-game.fixture';

const seat = (
  seatId: string,
  team: 0 | 1,
  hand: string[],
  isCOM = true,
): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  team,
  hand,
  isPasser: false,
  isCOM,
});

const rivals = (hand: string[], partnerIsCom = true) => [
  seat('rival', 1, [...hand]),
  seat('partner', 0, [...hand], partnerIsCom),
  seat('second-rival', 1, [...hand]),
];

const finishedField = (): CompletedField => ({
  cards: ['5♣', '6♣', '7♣', '8♣'],
  winnerSeatId: asSeatId('winner'),
  winnerTeam: 0,
  dealerSeatId: asSeatId('winner'),
});

describe('COM chombo reports for a lone human', () => {
  let fixture: Awaited<ReturnType<typeof createGame>>;
  let dispatched: string[];
  let recovery: {
    clearRoom: jest.Mock;
    trigger: jest.Mock;
    scheduleFieldCompletion: jest.Mock;
  };
  let gateway: GameGateway;
  const client = {
    id: 'socket-1',
    data: { user: { id: 'winner' } },
    emit: jest.fn(),
  } as unknown as Socket & { emit: jest.Mock };

  async function setUp(hand: string[], others: DomainPlayer[]) {
    fixture = await createGame(hand, others);
    const state = fixture.game.getState();
    state.playState!.negriCard = '5♦';
    state.playState!.negriSeatId = asSeatId('winner');
    dispatched = [];
    recovery = {
      clearRoom: jest.fn(),
      trigger: jest.fn(),
      scheduleFieldCompletion: jest.fn(),
    };
    const GatewayConstructor = GameGateway as unknown as new (
      ...dependencies: object[]
    ) => GameGateway;
    gateway = new GatewayConstructor(...Array.from({ length: 31 }, () => ({})));
    Object.assign(gateway, {
      playCardUseCase: fixture.play,
      selectNegriUseCase: fixture.negri,
      reportChomboUseCase: fixture.report,
      activityTracker: { recordActivity: jest.fn() },
      spectatorGatewayEffectsService: { rejectAction: () => false },
      accountActionGateService: {
        ensureActiveSocketActor: jest.fn().mockResolvedValue({ allowed: true }),
      },
      roomGameActionQueueService: new RoomGameActionQueueService(),
      turnMonitorService: { clearMonitor: jest.fn() },
      comAutoPlayRecoveryService: recovery,
      dispatchEvents: (events?: GatewayEvent[]) =>
        dispatched.push(...(events ?? []).map((event) => event.event)),
    });
  }
  const play = (card: string) =>
    gateway.handlePlayCard(client, { roomId: 'room-1', card });
  const settledFoul = () => {
    const settlement = fixture.game.getState().roundSettlement;
    return settlement && 'chomboReport' in settlement
      ? settlement.chomboReport
      : undefined;
  };

  afterEach(async () => {
    client.emit.mockClear();
    await fixture.module.close();
  });

  function leadWith(card: string) {
    fixture.game.getState().playState!.currentField = {
      cards: [card],
      playedBySeatIds: [asSeatId('rival')],
      baseCard: card,
      dealerSeatId: asSeatId('rival'),
      isComplete: false,
    };
  }

  it('shows the wrong card, then reports it and stops the round', async () => {
    await setUp(['5♠', '6♦', '7♦'], rivals(['8♠', '9♦', '10♦']));
    leadWith('9♠');

    await play('6♦');

    expect(client.emit).not.toHaveBeenCalled();
    expect(dispatched.indexOf('card-played')).toBe(0);
    expect(dispatched.indexOf('chombo-resolved')).toBeGreaterThan(0);
    expect(dispatched).toContain('round-results');
    expect(settledFoul()).toMatchObject({
      reporterSeatId: 'rival',
      violatorSeatId: 'winner',
      violationType: 'wrong-suit',
    });
    expect(fixture.game.getState()).toMatchObject({
      gamePhase: 'round-end',
      roundSettlement: {
        kind: 'chombo-correct',
        awardedTeam: 1,
        scorePending: true,
      },
    });
    expect(recovery.trigger).not.toHaveBeenCalled();
  });

  it('does not complete a field whose fourth card was the foul', async () => {
    await setUp(['5♠', '6♦', '7♦'], rivals(['8♠', '9♦', '10♦']));
    fixture.game.getState().playState!.currentField = {
      cards: ['9♠', '10♠', 'Q♠'],
      playedBySeatIds: ['rival', 'partner', 'second-rival'].map(asSeatId),
      baseCard: '9♠',
      dealerSeatId: asSeatId('rival'),
      isComplete: false,
    };

    await play('6♦');

    expect(settledFoul()?.violationType).toBe('wrong-suit');
    expect(recovery.scheduleFieldCompletion).not.toHaveBeenCalled();
  });

  it('reports four jacks kept in play', async () => {
    await setUp(
      ['J♠', 'J♣', 'J♥', 'J♦', '5♠'],
      rivals(['8♠', '9♦', '10♦']),
    );
    await play('5♠');
    expect(settledFoul()?.violationType).toBe('four-jack');
  });

  it('reports a last tanzen from a card and from a late Negri', async () => {
    await setUp(['5♠', 'JOKER'], rivals(['8♠', '9♦']));
    await play('5♠');
    expect(settledFoul()?.violationType).toBe('last-tanzen');
    await fixture.module.close();

    await setUp(['5♠', 'JOKER'], rivals(['8♠']));
    const state = fixture.game.getState();
    state.playState!.negriCard = null;
    state.blowState.declarations = [state.blowState.currentHighestDeclaration!];
    await gateway.handleSelectNegri(client, { roomId: 'room-1', card: '5♠' });
    expect(dispatched.indexOf('play-setup-complete')).toBeLessThan(
      dispatched.indexOf('chombo-resolved'),
    );
    expect(settledFoul()?.violationType).toBe('last-tanzen');
  });

  describe('when the Negri is forgotten', () => {
    async function forgetNegri(completedFields: number) {
      await setUp(['5♠', '6♠', '7♠'], rivals(['8♠', '9♠']));
      const playState = fixture.game.getState().playState!;
      playState.negriCard = null;
      playState.negriSeatId = null;
      if (completedFields > 0) {
        playState.fields = Array.from(
          { length: completedFields },
          finishedField,
        );
        playState.chomboViolations = [
          fixture.chombo.recordViolation(asSeatId('winner'), 'negri-forget'),
        ];
      }
    }

    it.each([0, 3])('plays on after %i fields', async (completedFields) => {
      await forgetNegri(completedFields);
      await play('5♠');
      expect(dispatched).toContain('card-played');
      expect(dispatched).not.toContain('chombo-resolved');
      expect(fixture.game.getState().gamePhase).toBe('play');
      expect(recovery.trigger).toHaveBeenCalled();
    });

    it('reports it on the card played to the fifth field', async () => {
      await forgetNegri(4);
      await play('5♠');
      expect(settledFoul()?.violationType).toBe('negri-forget');
    });

    it('stays quiet when the Negri is placed before that card', async () => {
      await forgetNegri(4);
      const { blowState } = fixture.game.getState();
      blowState.declarations = [blowState.currentHighestDeclaration!];
      await gateway.handleSelectNegri(client, {
        roomId: 'room-1',
        card: '7♠',
      });
      expect(fixture.game.getState().playState!.negriCard).toBe('7♠');
      await play('5♠');
      expect(dispatched).not.toContain('chombo-resolved');
    });
  });

  it('leaves the report to people when another human is seated', async () => {
    await setUp(['5♠', '6♦', '7♦'], rivals(['8♠', '9♦', '10♦'], false));
    leadWith('9♠');
    await play('6♦');
    expect(dispatched).not.toContain('chombo-resolved');
    expect(fixture.game.getState().playState!.chomboViolations).toHaveLength(1);
    expect(recovery.trigger).toHaveBeenCalled();
  });

  it('does not bring up a foul made before the other human left', async () => {
    await setUp(['5♠', '6♠', '7♠'], rivals(['8♠', '9♠']));
    fixture.game.getState().playState!.chomboViolations = [
      {
        ...fixture.chombo.recordViolation(asSeatId('winner'), 'wrong-suit'),
        timestamp: Date.now() - 60_000,
      },
    ];
    await play('5♠');
    expect(dispatched).not.toContain('chombo-resolved');
    expect(fixture.game.getState().gamePhase).toBe('play');
  });

  it.each(['reloaded', 'restored from memory'])(
    'keeps the game moving when the report cannot be saved: %s',
    async (recoveredBy) => {
      await setUp(['5♠', '6♦', '7♦'], rivals(['8♠', '9♦', '10♦']));
      leadWith('9♠');
      const { game } = fixture;
      const save = async () => {
        await GameStateService.prototype.saveState.call(game);
      };
      const saveState = jest
        .spyOn(game, 'saveState')
        .mockImplementationOnce(save)
        .mockRejectedValueOnce(new Error('save failed'));
      if (recoveredBy !== 'reloaded') {
        jest
          .spyOn(fixture.game, 'loadState')
          .mockRejectedValue(new Error('load failed'));
      }

      await play('6♦');

      expect(saveState).toHaveBeenCalledTimes(2);
      const state = fixture.game.getState();
      expect(state.gamePhase).toBe('play');
      expect(state.roundSettlement).toBeFalsy();
      expect(state.playState!.currentField!.cards).toEqual(['9♠', '6♦']);
      expect(client.emit).not.toHaveBeenCalled();
      expect(dispatched).not.toContain('chombo-resolved');
      expect(recovery.trigger).toHaveBeenCalled();
    },
  );
});
