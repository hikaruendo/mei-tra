import { asSeatId } from '../../types/identity.types';
import type { GameMode } from '../../types/room.types';
import type { DomainPlayer } from '../../types/game.types';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';
import { SelectBaseSuitUseCase } from '../select-base-suit.use-case';
import { createGame } from './chombo-game.fixture';

const winner = asSeatId('winner');
const seat2 = asSeatId('seat-2');
const firstBlower = asSeatId('seat-3');
const seat4 = asSeatId('seat-4');

const player = (seatId: string, team: 0 | 1, hand: string[]): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  team,
  hand,
  isPasser: true,
  isCOM: false,
});

/**
 * A table whose blow opened at seat-3 and was won by the `winner` seat, taken
 * into the play phase by the last pass.
 */
async function startPlay(options: {
  gameMode: GameMode;
  winnerIsCom: boolean;
}) {
  const fixture = await createGame(
    ['JOKER', '5♠'],
    [
      player(seat2, 1, ['6♠', '7♥']),
      player(firstBlower, 0, ['7♠', '8♥']),
      { ...player(seat4, 1, ['8♠', '9♥']), isPasser: false },
    ],
  );
  Object.assign(fixture.room, {
    players: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date(),
  });
  fixture.room.settings.gameMode = options.gameMode;
  const state = fixture.game.getState();
  state.players[0].isCOM = options.winnerIsCom;
  state.gamePhase = 'blow';
  state.agari = '6♦';
  state.currentSeatId = seat4;
  state.blowState.declarations = [state.blowState.currentHighestDeclaration!];
  state.playState = {
    currentField: {
      cards: [],
      playedBySeatIds: [],
      baseCard: '',
      dealerSeatId: firstBlower,
      isComplete: false,
    },
    negriCard: null,
    negriSeatId: null,
    neguri: {},
    fields: [],
    lastWinnerSeatId: null,
    openDeclared: false,
    openDeclarerSeatId: null,
    fieldCheckpoint: null,
  };

  expect(
    await fixture.pass.execute({ roomId: 'room-1', actorId: seat4 }),
  ).toMatchObject({ success: true });
  expect(fixture.game.getState().gamePhase).toBe('play');

  const unused = {} as never;
  const com = new ComAutoPlayUseCase(
    fixture.roomService as never,
    { isComPlayer: (p: DomainPlayer) => p.isCOM === true } as never,
    {
      chooseNegriCard: () => '5♠',
      choosePlayCard: () => 'JOKER',
      chooseBaseSuit: () => '♠',
    } as never,
    fixture.play,
    unused,
    unused,
    unused,
    unused,
    fixture.negri,
    unused,
  );
  return {
    ...fixture,
    com,
    baseSuit: new SelectBaseSuitUseCase(fixture.roomService as never),
  };
}

describe('a Joker led into the first field by a declarer who did not open the blow', () => {
  it.each(['normal', 'pro'] as const)(
    'lets a COM declarer choose the base suit and passes the turn (%s)',
    async (gameMode) => {
      const { com, game } = await startPlay({ gameMode, winnerIsCom: true });

      await com.execute({ roomId: 'room-1' });
      expect(game.getState().playState?.negriCard).toBe('5♠');
      const result = await com.execute({ roomId: 'room-1' });

      expect(result.success).toBe(true);
      expect(game.getState().playState?.currentField).toMatchObject({
        cards: ['JOKER'],
        baseSuit: '♠',
        dealerSeatId: winner,
      });
      expect(game.getState().currentSeatId).toBe(seat2);
    },
  );

  it.each([
    ['normal', true],
    ['pro', true],
    ['pro', false],
  ] as const)(
    'lets a human declarer choose the base suit and passes the turn (%s, negri placed: %s)',
    async (gameMode, placesNegri) => {
      const { baseSuit, negri, play, game } = await startPlay({
        gameMode,
        winnerIsCom: false,
      });
      if (placesNegri) {
        expect(
          await negri.execute({
            roomId: 'room-1',
            actorId: winner,
            card: '5♠',
          }),
        ).toMatchObject({ success: true });
      }
      expect(
        await play.execute({
          roomId: 'room-1',
          actorId: winner,
          card: 'JOKER',
        }),
      ).toMatchObject({ success: true });

      expect(
        await baseSuit.execute({
          roomId: 'room-1',
          actorId: winner,
          suit: '♠',
        }),
      ).toMatchObject({ success: true });
      expect(game.getState().playState?.currentField).toMatchObject({
        baseSuit: '♠',
        dealerSeatId: winner,
      });
      expect(game.getState().currentSeatId).toBe(seat2);
    },
  );
});

describe('a table already waiting for the base suit of a led Joker', () => {
  /** What the server saved while the field still named the first blower. */
  async function stuckTable(winnerIsCom: boolean) {
    const table = await startPlay({ gameMode: 'normal', winnerIsCom: false });
    await table.negri.execute({
      roomId: 'room-1',
      actorId: winner,
      card: '5♠',
    });
    await table.play.execute({
      roomId: 'room-1',
      actorId: winner,
      card: 'JOKER',
    });
    const state = table.game.getState();
    state.playState!.currentField!.dealerSeatId = firstBlower;
    state.players[0].isCOM = winnerIsCom;
    return table;
  }

  it('moves on when the seat is a COM, without playing a second card', async () => {
    const { com, game } = await stuckTable(true);

    const result = await com.execute({ roomId: 'room-1' });

    expect(result).toMatchObject({ success: true });
    expect(result.completeFieldTrigger).toBeUndefined();
    expect(result.events.map((event) => event.event)).toEqual([
      'field-updated',
      'update-turn',
    ]);
    expect(game.getState().playState?.currentField).toMatchObject({
      cards: ['JOKER'],
      baseSuit: '♠',
    });
    expect(game.getState().currentSeatId).toBe(seat2);
  });

  it('accepts the base suit from the human who led the Joker, and nobody else', async () => {
    const { baseSuit, game } = await stuckTable(false);

    for (const actorId of [firstBlower, seat2]) {
      expect(
        await baseSuit.execute({ roomId: 'room-1', actorId, suit: '♥' }),
      ).toMatchObject({ success: false });
    }
    expect(
      await baseSuit.execute({ roomId: 'room-1', actorId: winner, suit: '♠' }),
    ).toMatchObject({ success: true });
    expect(game.getState().currentSeatId).toBe(seat2);

    // A repeated tap must not pass the turn a second time.
    expect(
      await baseSuit.execute({ roomId: 'room-1', actorId: winner, suit: '♠' }),
    ).toMatchObject({
      success: false,
      error: 'Cannot select base suit now',
    });
    expect(game.getState().currentSeatId).toBe(seat2);
  });
});
