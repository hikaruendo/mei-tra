import { asSeatId } from '../../types/identity.types';
import { createGame } from './chombo-game.fixture';
import { GameStateVersionConflictError } from '../../domain/game-state-version-conflict';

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
          chomboReport: {
            reporterName: 'Opponent',
            violatorName: 'Winner',
            reporterSeatId: asSeatId('opponent'),
            violatorSeatId: asSeatId('winner'),
            violationType: 'wrong-suit',
          },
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
  it('加点保存後に次の配札の保存が失敗しても、履歴と加点を重ねず再開する', async () => {
    const fixture = await reportPending();
    try {
      const persist = fixture.repository.update.getMockImplementation()!;
      fixture.repository.update
        .mockImplementationOnce(persist)
        .mockRejectedValueOnce(new Error('配札を保存できませんでした'));
      const result = await fixture.confirm.execute(
        'room-1',
        asSeatId('winner'),
      );
      expect(result.success).toBe(true);
      expect(fixture.game.getState().roundNumber).toBe(2);
      expect(fixture.game.getState().teamScores[1].total).toBe(5);
      expect(fixture.game.getState().teamScoreRecords[1]).toHaveLength(1);
      expect(
        fixture.loggedEvents.filter(
          (event) => event.actionType === 'round_completed',
        ),
      ).toHaveLength(1);
      expect(
        fixture.loggedEvents.filter(
          (event) => event.actionType === 'round_reset',
        ),
      ).toHaveLength(1);
    } finally {
      await fixture.module.close();
    }
  });

  it('競合した確認は他の更新の勝敗処理を重複して返さない', async () => {
    const fixture = await reportPending(5);
    try {
      const persist = fixture.repository.update.getMockImplementation()!;
      fixture.repository.update.mockImplementationOnce(async (...args) => {
        await persist(...args);
        throw new GameStateVersionConflictError();
      });
      const result = await fixture.confirm.execute(
        'room-1',
        asSeatId('winner'),
      );
      expect(result.success).toBe(false);
      expect(result.gameOver).toBeUndefined();
      expect(fixture.game.getState().gameOver?.winningTeam).toBe(1);
      expect(fixture.game.getState().teamScores[1].total).toBe(5);
      expect(
        fixture.loggedEvents.filter(
          (event) => event.actionType === 'game_over',
        ),
      ).toHaveLength(0);
    } finally {
      await fixture.module.close();
    }
  });

  it.each([
    [5, 1],
    [30, 1],
    [30, 2],
  ])(
    '保存%d点・%d回目の応答欠落でも通知と進行を完了する',
    async (pointsToWin, lostResponseAt) => {
      const fixture = await reportPending(pointsToWin);
      try {
        const persist = fixture.repository.update.getMockImplementation()!;
        for (let index = 1; index < lostResponseAt; index++) {
          fixture.repository.update.mockImplementationOnce(persist);
        }
        let committed: ReturnType<typeof fixture.game.getState> | null = null;
        fixture.repository.update.mockImplementationOnce(async (...args) => {
          committed = await persist(...args);
          throw new Error('保存後の応答が失われました');
        });
        const result = await fixture.confirm.execute(
          'room-1',
          asSeatId('winner'),
        );
        expect(result.success).toBe(true);
        const state = fixture.game.getState();
        expect(state.teamScores[1].total).toBe(5);
        expect(state.teamScoreRecords[1]).toHaveLength(1);
        expect(
          fixture.loggedEvents.filter(
            (event) => event.actionType === 'round_completed',
          ),
        ).toHaveLength(1);
        if (pointsToWin === 5) {
          expect(result.gameOver?.winningTeam).toBe(1);
          expect(
            result.events?.some((event) => event.event === 'game-over'),
          ).toBe(true);
          expect(
            fixture.loggedEvents.filter(
              (event) => event.actionType === 'game_over',
            ),
          ).toHaveLength(1);
        } else {
          expect(state.roundNumber).toBe(2);
          expect(state.gamePhase).toBe('blow');
          expect(
            result.events?.some((event) => event.event === 'new-round-started'),
          ).toBe(true);
          expect(
            fixture.loggedEvents.filter(
              (event) => event.actionType === 'round_reset',
            ),
          ).toHaveLength(1);
          if (lostResponseAt === 2) {
            expect(state.players.map((player) => player.hand)).toEqual(
              committed!.players.map((player) => player.hand),
            );
          }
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
      expect(fixture.game.getState().roundSettlement).toMatchObject({
        scorePending: true,
        chomboReport: {
          reporterName: 'Opponent',
          violatorName: 'Winner',
          reporterSeatId: 'opponent',
          violatorSeatId: 'winner',
          violationType: 'wrong-suit',
        },
      });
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
