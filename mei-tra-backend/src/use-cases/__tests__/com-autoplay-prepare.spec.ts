import { buildComObservation } from '../../domain/com/observation';
import type { IPlayService } from '../../services/interfaces/play-service.interface';
import type { DomainPlayer, GameState, Team } from '../../types/game.types';
import { asSeatId, type SeatId } from '../../types/identity.types';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';
import type { CompleteFieldTrigger } from '../interfaces/play-card.use-case.interface';
import { createGame } from './chombo-game.fixture';

const com = (seatId: string, team: Team, hand: string[]): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  team,
  hand,
  isPasser: false,
  isCOM: true,
});

/** Four seats with two cards left; the right seat's 9♠ takes the first field. */
async function setup(comStrength: 'normal' | 'strong' = 'strong') {
  const fixture = await createGame(
    ['5♠', '6♠'],
    [
      com('left', 1, ['7♠', '7♦']),
      com('partner', 0, ['8♠', '8♦']),
      com('right', 1, ['9♠', '9♦']),
    ],
  );
  // Completing a field syncs the room, which needs the room's own details.
  const now = new Date();
  Object.assign(fixture.room, {
    players: [],
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now,
  });
  Object.assign(fixture.room.settings, { gameMode: 'normal', comStrength });
  const state = fixture.game.getState();
  Object.assign(state.playState!, {
    negriCard: '5♦',
    negriSeatId: asSeatId('winner'),
    currentField: {
      cards: [],
      playedBySeatIds: [],
      baseCard: '',
      dealerSeatId: asSeatId('winner'),
      isComplete: false,
    },
  });
  const asked: { kind: string; seen: unknown; waitMs: number }[] = [];
  const search = {
    prepare: (
      kind: string,
      asking: GameState,
      seatId: SeatId,
      mode: 'normal',
      waitMs: number,
    ) =>
      asked.push({
        kind,
        seen: buildComObservation(asking, seatId, mode),
        waitMs,
      }),
  };
  const playService = fixture.module.get<IPlayService>('IPlayService');
  const unused = {} as never;
  const useCase = new ComAutoPlayUseCase(
    fixture.roomService as never,
    { isComPlayer: (player: DomainPlayer) => player.isCOM === true } as never,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    undefined,
    search as never,
    playService,
  );
  return {
    ...fixture,
    state,
    asked,
    prepare: () => useCase.prepare({ roomId: 'room-1', waitMs: 1_500 }),
  };
}

type Fixture = Awaited<ReturnType<typeof setup>>;

async function playCards(fixture: Fixture, cards: [string, string][]) {
  let trigger: CompleteFieldTrigger | undefined;
  for (const [actorId, card] of cards) {
    const played = await fixture.play.execute({
      roomId: 'room-1',
      actorId,
      card,
    });
    expect(played.success).toBe(true);
    trigger = played.completeFieldTrigger;
  }
  return trigger;
}

describe('ComAutoPlayUseCase.prepare', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  beforeEach(() => {
    process.env.COM_SEARCH_ENABLED = 'true';
  });
  afterEach(() => {
    if (original === undefined) delete process.env.COM_SEARCH_ENABLED;
    else process.env.COM_SEARCH_ENABLED = original;
  });

  it('asks about the position the next COM will play from', async () => {
    const fixture = await setup();
    await playCards(fixture, [['winner', '5♠']]);
    await fixture.prepare();
    expect(fixture.asked).toHaveLength(1);
    expect(fixture.asked[0]).toMatchObject({
      kind: 'play',
      seen: { seatId: 'left', hand: ['7♠', '7♦'] },
    });
    expect(fixture.asked[0].waitMs).toBeGreaterThan(1_300);
  });

  it('asks about the lead exactly as the settled field leaves it', async () => {
    const fixture = await setup();
    const trigger = await playCards(fixture, [
      ['winner', '5♠'],
      ['left', '7♠'],
      ['partner', '8♠'],
      ['right', '9♠'],
    ]);
    const before = structuredClone(fixture.state);
    await fixture.prepare();
    expect(fixture.state).toEqual(before);

    const completed = await fixture.completeField.execute({
      roomId: 'room-1',
      field: trigger!.field,
      fieldIdentity: trigger!.fieldIdentity,
    });
    expect(completed.success).toBe(true);
    const settled = buildComObservation(
      fixture.game.getState(),
      asSeatId('right'),
      'normal',
    );
    expect(fixture.asked[0].seen).toEqual(settled);
  });

  it('does not search for a human seat, a negri, a finished game or a よわい room', async () => {
    const human = await setup();
    await human.prepare();
    expect(human.asked).toEqual([]);

    const negri = await setup();
    negri.state.players[0].isCOM = true;
    negri.state.playState!.negriCard = null;
    await negri.prepare();
    expect(negri.asked).toEqual([]);

    const over = await setup();
    over.state.players[0].isCOM = true;
    over.state.gameOver = { winner: 0 } as never;
    await over.prepare();
    expect(over.asked).toEqual([]);

    const weak = await setup('normal');
    await playCards(weak, [['winner', '5♠']]);
    await weak.prepare();
    expect(weak.asked).toEqual([]);
  });

  it('searches only while one of the seat owners is connected', async () => {
    const fixture = await setup();
    await playCards(fixture, [['winner', '5♠']]);
    Object.assign(fixture.room, {
      players: [
        { seatId: asSeatId('winner'), isCOM: false, userId: 'user-1' },
        { seatId: asSeatId('left'), isCOM: true },
      ],
    });
    const connection = jest.spyOn(fixture.game, 'getPlayerConnectionState');
    connection.mockReturnValue(null);
    await fixture.prepare();
    expect(fixture.asked).toEqual([]);

    connection.mockReturnValue({ socketId: 'socket-1' } as never);
    await fixture.prepare();
    expect(fixture.asked).toHaveLength(1);
  });

  it('does not search a card for a COM that only has to name the Joker suit', async () => {
    const fixture = await setup();
    fixture.state.players[0].isCOM = true;
    Object.assign(fixture.state.playState!.currentField!, {
      cards: ['JOKER'],
      playedBySeatIds: [asSeatId('winner')],
      baseCard: 'JOKER',
    });
    await fixture.prepare();
    expect(fixture.asked).toEqual([]);
  });

  it('does nothing while the switch is off', async () => {
    delete process.env.COM_SEARCH_ENABLED;
    const fixture = await setup();
    await playCards(fixture, [['winner', '5♠']]);
    await fixture.prepare();
    expect(fixture.asked).toEqual([]);
  });
});
