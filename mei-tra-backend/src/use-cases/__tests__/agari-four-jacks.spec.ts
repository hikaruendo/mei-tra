import type { DomainPlayer, Team } from '../../types/game.types';
import type { GameMode } from '../../types/room.types';
import { asSeatId } from '../../types/identity.types';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';
import {
  BROKEN_HAND_REVEAL_PENDING_ERROR,
  BROKEN_HAND_REVEAL_PENDING_TTL_MS,
  REQUIRED_BROKEN_HAND_REVEAL_ERROR,
} from '../helpers/broken-hand.helper';
import { createGame } from './chombo-game.fixture';

const passer = (seatId: string, team: Team): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  team,
  hand: ['A♥'],
  isPasser: true,
});

/** The first bidder has bid six and holds three jacks; the agari is the fourth. */
async function setup(
  gameMode: GameMode,
  { isCOM = false, agari = 'J♦' }: { isCOM?: boolean; agari?: string } = {},
) {
  const fixture = await createGame(
    ['J♠', 'J♥', 'J♣', '5♠'],
    [
      passer('left', 1),
      passer('partner', 0),
      { ...passer('right', 1), isPasser: false },
    ],
  );
  fixture.room.settings.gameMode = gameMode;
  const state = fixture.game.getState();
  const bid = state.blowState.currentHighestDeclaration!;
  state.gamePhase = 'blow';
  state.agari = agari;
  state.players[0].isCOM = isCOM;
  state.currentSeatId = asSeatId('right');
  state.blowState.declarations = [bid];
  state.blowState.actionHistory = [
    { ...bid, type: 'declare' },
    { type: 'pass', seatId: asSeatId('left'), timestamp: 2 },
    { type: 'pass', seatId: asSeatId('partner'), timestamp: 3 },
  ];
  state.blowState.currentBlowIndex = 0;

  const passed = await fixture.pass.execute({
    roomId: 'room-1',
    actorId: 'right',
  });
  expect(passed.success).toBe(true);
  expect(fixture.game.getState().gamePhase).toBe('play');

  const unused = {} as never;
  const autoplay = new ComAutoPlayUseCase(
    fixture.roomService as never,
    { isComPlayer: (player: DomainPlayer) => player.isCOM === true } as never,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    unused,
    fixture.broken,
  );
  return {
    ...fixture,
    winner: () => fixture.game.getState().players[0],
    autoplay: () => autoplay.execute({ roomId: 'room-1' }),
    reveal: () =>
      fixture.broken.prepare({
        roomId: 'room-1',
        actorId: 'winner',
        seatId: asSeatId('winner'),
      }),
    setNegri: (card: string) =>
      fixture.negri.execute({ roomId: 'room-1', actorId: 'winner', card }),
    playCard: (card: string) =>
      fixture.play.execute({ roomId: 'room-1', actorId: 'winner', card }),
  };
}

type Fixture = Awaited<ReturnType<typeof setup>>;

const withFixture = async (
  fixture: Fixture,
  run: (fixture: Fixture) => Promise<void>,
) => {
  try {
    await run(fixture);
  } finally {
    await fixture.module.close();
  }
};

const expectRedealtToSameFirstBidder = (fixture: Fixture) => {
  const state = fixture.game.getState();
  expect(state.gamePhase).toBe('blow');
  expect(state.blowState.currentBlowIndex).toBe(0);
  expect(state.currentSeatId).toBe('winner');
  expect(state.blowState.declarations).toEqual([]);
  expect(state.blowState.currentHighestDeclaration).toBeNull();
  expect(state.players.map((player) => player.hand.length)).toEqual([
    10, 10, 10, 10,
  ]);
  expect(state.pendingBrokenHandReveal).toBeNull();
};

describe('Four jacks completed by the agari', () => {
  it.each([
    ['a player in normal mode', 'normal', false],
    ['a COM in normal mode', 'normal', true],
    ['a COM in pro mode', 'pro', true],
  ] as const)('redeals by itself for %s', async (_name, mode, isCOM) => {
    await withFixture(await setup(mode, { isCOM }), async (fixture) => {
      const result = await fixture.autoplay();

      expect(result.success).toBe(true);
      expect(result.events).toContainEqual(
        expect.objectContaining({
          event: 'broken-hand-revealed',
          payload: {
            seatId: 'winner',
            hand: ['5♠', 'J♠', 'J♦', 'J♣', 'J♥'],
          },
        }),
      );
      const completion = await fixture.broken.finalize(
        result.brokenHandRevealTrigger!.followUp,
      );
      expect(completion.success).toBe(true);
      expectRedealtToSameFirstBidder(fixture);
    });
  });

  it('refuses the negri and a card in normal mode', async () => {
    await withFixture(await setup('normal'), async (fixture) => {
      const refused = {
        success: false,
        error: REQUIRED_BROKEN_HAND_REVEAL_ERROR,
      };
      expect(await fixture.setNegri('5♠')).toMatchObject(refused);
      expect(await fixture.playCard('5♠')).toMatchObject(refused);
    });
  });

  it('leaves the reveal to a player in pro mode', async () => {
    await withFixture(await setup('pro'), async (fixture) => {
      const untouched = await fixture.autoplay();
      expect(untouched.brokenHandRevealTrigger).toBeUndefined();

      const preparation = await fixture.reveal();
      expect(preparation.success).toBe(true);

      const pending = {
        success: false,
        error: BROKEN_HAND_REVEAL_PENDING_ERROR,
      };
      expect(await fixture.setNegri('5♠')).toMatchObject(pending);
      expect(await fixture.playCard('5♠')).toMatchObject(pending);
      expect(
        await fixture.open.execute({ roomId: 'room-1', actorId: 'winner' }),
      ).toMatchObject(pending);
      expect(
        await fixture.report.execute({
          roomId: 'room-1',
          actorId: 'left',
          violatorSeatId: asSeatId('winner'),
          violationType: 'four-jack',
        }),
      ).toMatchObject({ success: false });
      expect(fixture.game.getState().gamePhase).toBe('play');

      const completion = await fixture.broken.finalize(preparation.followUp!);
      expect(completion.success).toBe(true);
      expectRedealtToSameFirstBidder(fixture);
    });
  });

  describe('when the redeal never came, as after a restart', () => {
    const setupLapsed = async () => {
      const fixture = await setup('pro');
      expect((await fixture.reveal()).success).toBe(true);
      fixture.game.getState().pendingBrokenHandReveal!.startedAt -=
        BROKEN_HAND_REVEAL_PENDING_TTL_MS + 1;
      return fixture;
    };

    it('redeals after the hand is revealed again', async () => {
      await withFixture(await setupLapsed(), async (fixture) => {
        const preparation = await fixture.reveal();
        expect(preparation.success).toBe(true);

        const completion = await fixture.broken.finalize(preparation.followUp!);
        expect(completion.success).toBe(true);
        expectRedealtToSameFirstBidder(fixture);
      });
    });

    it('keeps the negri the player sets instead', async () => {
      await withFixture(await setupLapsed(), async (fixture) => {
        expect((await fixture.setNegri('5♠')).success).toBe(true);

        const state = fixture.game.getState();
        expect(state.playState?.negriCard).toBe('5♠');
        expect(state.playState?.revealedHands).toEqual({});
        expect(state.pendingBrokenHandReveal).toBeNull();
      });
    });
  });

  it.each(['5♠', 'J♠'])(
    'counts setting %s as the negri as a four-jack chombo in pro mode',
    async (card) => {
      await withFixture(await setup('pro'), async (fixture) => {
        expect((await fixture.setNegri(card)).success).toBe(true);
        expect(
          fixture.game
            .getState()
            .playState?.chomboViolations?.map(({ type }) => type),
        ).toContain('four-jack');
        expect((await fixture.reveal()).success).toBe(false);
      });
    },
  );

  it('plays on when the agari is another card', async () => {
    await withFixture(
      await setup('normal', { agari: 'K♦' }),
      async (fixture) => {
        expect(fixture.winner().hasRequiredBroken).toBe(false);
        expect((await fixture.reveal()).success).toBe(false);
        expect((await fixture.setNegri('5♠')).success).toBe(true);
      },
    );
  });
});
