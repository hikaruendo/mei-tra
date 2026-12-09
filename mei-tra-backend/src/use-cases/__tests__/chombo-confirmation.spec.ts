import { asSeatId } from '../../types/identity.types';
import { createGame } from './chombo-game.fixture';

describe('チョンボのホスト確認', () => {
  it.each([true, false])(
    '判定%sの加点と勝利を確認まで保留する',
    async (isCorrect) => {
      const fixture = await createGame(['A♠', 'K♠']);
      try {
        const state = fixture.game.getState();
        state.pointsToWin = 5;
        state.playState!.chomboRoundNumber = state.roundNumber;
        state.playState!.chomboViolations = isCorrect
          ? [
              {
                type: 'wrong-suit',
                violatorSeatId: asSeatId('winner'),
                timestamp: 1,
                reportedBySeatId: null,
                isExpired: false,
              },
            ]
          : [];
        const result = await fixture.report.execute({
          roomId: 'room-1',
          actorId: 'opponent',
          violatorSeatId: asSeatId('winner'),
          violationType: 'wrong-suit',
        });
        expect(result.success).toBe(true);
        expect(state.teamScores).toEqual({
          0: { play: 0, total: 0 },
          1: { play: 0, total: 0 },
        });
        expect(state.gameOver).toBeFalsy();
        expect(result.gameOver).toBeUndefined();
        expect(fixture.game.getState().gamePhase).toBe('round-end');
        expect(state.roundSettlement).toMatchObject({
          scorePending: true,
          awardedTeam: isCorrect ? 1 : 0,
          pointsAwarded: 5,
        });
        expect(
          fixture.loggedEvents.some(
            (event) => event.actionType === 'round_completed',
          ),
        ).toBe(false);
      } finally {
        await fixture.module.close();
      }
    },
  );
});

const reportPending = async (pointsToWin = 30) => {
  const fixture = await createGame(
    ['A♠', 'K♠'],
    [
      {
        seatId: asSeatId('opponent'),
        name: 'Opponent',
        team: 1,
        hand: ['A♥'],
        isPasser: false,
      },
      {
        seatId: asSeatId('partner'),
        name: 'Partner',
        team: 0,
        hand: ['A♦'],
        isPasser: false,
      },
      {
        seatId: asSeatId('right'),
        name: 'Right',
        team: 1,
        hand: ['A♣'],
        isPasser: false,
      },
    ],
  );
  const state = fixture.game.getState();
  state.pointsToWin = pointsToWin;
  state.playState!.chomboRoundNumber = state.roundNumber;
  state.playState!.chomboViolations = [
    {
      type: 'wrong-suit',
      violatorSeatId: asSeatId('winner'),
      timestamp: 1,
      reportedBySeatId: null,
      isExpired: false,
    },
  ];
  await fixture.report.execute({
    roomId: 'room-1',
    actorId: 'opponent',
    violatorSeatId: asSeatId('winner'),
    violationType: 'wrong-suit',
  });
  return fixture;
};

describe('チョンボ確認の遷移・復元', () => {
  it.each([5, 30])(
    'ホスト確認で一度だけ5点を加算する（勝利点%s）',
    async (pointsToWin) => {
      const fixture = await reportPending(pointsToWin);
      try {
        const rejected = await fixture.confirm.execute(
          'room-1',
          asSeatId('opponent'),
        );
        expect(rejected.success).toBe(false);
        expect(fixture.game.getState().teamScores[1].total).toBe(0);
        const confirmed = await fixture.confirm.execute(
          'room-1',
          asSeatId('winner'),
        );
        expect(confirmed.success).toBe(true);
        expect(fixture.game.getState().teamScores[1].total).toBe(5);
        expect(fixture.game.getState().teamScoreRecords[1]).toHaveLength(1);
        expect(
          fixture.loggedEvents.filter(
            (event) => event.actionType === 'round_completed',
          ),
        ).toHaveLength(1);
        if (pointsToWin === 5) {
          expect(confirmed.gameOver?.winningTeam).toBe(1);
          expect(
            confirmed.events?.some((event) => event.event === 'game-over'),
          ).toBe(true);
        } else {
          expect(fixture.game.getState().gamePhase).toBe('blow');
          expect(fixture.game.getState().roundNumber).toBe(2);
          expect(fixture.game.getState().roundSettlement).toBeNull();
        }
        expect(
          (await fixture.confirm.execute('room-1', asSeatId('winner'))).success,
        ).toBe(false);
        expect(fixture.game.getState().teamScores[1].total).toBe(5);
      } finally {
        await fixture.module.close();
      }
    },
  );

  it('確認待ちを保存から復元してもホストだけが確定できる', async () => {
    const fixture = await reportPending();
    try {
      await fixture.game.loadState('room-1');
      expect(fixture.game.getState().roundSettlement?.scorePending).toBe(true);
      expect(fixture.game.getState().teamScores[1].total).toBe(0);
      fixture.room.hostSeatId = asSeatId('opponent');
      expect(
        (await fixture.confirm.execute('room-1', asSeatId('winner'))).success,
      ).toBe(false);
      expect(
        (await fixture.confirm.execute('room-1', asSeatId('opponent'))).success,
      ).toBe(true);
      expect(fixture.game.getState().teamScores[1].total).toBe(5);
    } finally {
      await fixture.module.close();
    }
  });

  it('確認待ち中はプレイ・オープン・再指摘を受け付けない', async () => {
    const fixture = await reportPending();
    try {
      expect(
        (
          await fixture.play.execute({
            roomId: 'room-1',
            actorId: 'winner',
            card: 'A♠',
          })
        ).success,
      ).toBe(false);
      expect(
        (await fixture.open.execute({ roomId: 'room-1', actorId: 'winner' }))
          .success,
      ).toBe(false);
      expect(
        (
          await fixture.report.execute({
            roomId: 'room-1',
            actorId: 'opponent',
            violatorSeatId: asSeatId('winner'),
            violationType: 'wrong-suit',
          })
        ).success,
      ).toBe(false);
      expect(fixture.game.getState().teamScores[1].total).toBe(0);
    } finally {
      await fixture.module.close();
    }
  });

  it('確定待ちに届く古い場の回収処理が判定を上書きしない', async () => {
    const fixture = await reportPending();
    try {
      const state = fixture.game.getState();
      const field = {
        cards: ['A♠', 'K♠', 'Q♠', '10♠'],
        playedBySeatIds: state.players.map((p) => p.seatId),
        baseCard: 'A♠',
        dealerSeatId: asSeatId('winner'),
        isComplete: true,
      };
      state.playState!.currentField = field;
      const pending = structuredClone(state.roundSettlement);
      const result = await fixture.completeField.execute({
        roomId: 'room-1',
        field,
      });
      expect(result).toEqual({ success: true, events: [] });
      expect(fixture.game.getState().roundSettlement).toEqual(pending);
      expect(fixture.game.getState().teamScores[1].total).toBe(0);
    } finally {
      await fixture.module.close();
    }
  });

  it('保存失敗後は確認待ちを復元し、再試行でも加点は一度になる', async () => {
    const fixture = await reportPending();
    try {
      fixture.repository.update.mockRejectedValueOnce(
        new Error('save unavailable'),
      );
      expect(
        (await fixture.confirm.execute('room-1', asSeatId('winner'))).success,
      ).toBe(false);
      expect(fixture.game.getState().roundSettlement?.scorePending).toBe(true);
      expect(fixture.game.getState().teamScores[1].total).toBe(0);
      expect(
        (await fixture.confirm.execute('room-1', asSeatId('winner'))).success,
      ).toBe(true);
      expect(fixture.game.getState().teamScores[1].total).toBe(5);
      expect(fixture.game.getState().teamScoreRecords[1]).toHaveLength(1);
      expect(
        fixture.loggedEvents.filter(
          (event) => event.actionType === 'round_completed',
        ),
      ).toHaveLength(1);
    } finally {
      await fixture.module.close();
    }
  });

  it('反映済みのチョンボ結果の復元では再加点しない', async () => {
    const fixture = await reportPending();
    try {
      const state = fixture.game.getState();
      state.roundSettlement = {
        roundNumber: 1,
        kind: 'chombo-correct',
        awardedTeam: 1,
        pointsAwarded: 5,
      };
      state.teamScores[1] = { play: 5, total: 5 };
      expect(
        (await fixture.confirm.execute('room-1', asSeatId('winner'))).success,
      ).toBe(true);
      expect(fixture.game.getState().teamScores[1].total).toBe(5);
    } finally {
      await fixture.module.close();
    }
  });
});
