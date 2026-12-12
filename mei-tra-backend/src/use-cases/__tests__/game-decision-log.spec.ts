import { asSeatId } from '../../types/identity.types';
import { createGame } from './chombo-game.fixture';

type Fixture = Awaited<ReturnType<typeof createGame>>;

const savedDecisions = (fixture: Fixture) =>
  fixture.repository.update.mock.calls.map(
    ([, patch]) => patch.lastAction ?? null,
  );

describe('decision log in committed state', () => {
  it('saves an illegal pro play and the report against it, each in its own frame', async () => {
    const fixture = await createGame(['A♥', 'A♠']);
    try {
      fixture.game.getState().playState!.currentField = {
        cards: ['A♠'],
        playedBySeatIds: [asSeatId('opponent')],
        baseCard: 'A♠',
        dealerSeatId: asSeatId('winner'),
        isComplete: false,
      };
      await fixture.play.execute({
        roomId: 'room-1',
        actorId: 'winner',
        card: 'A♥',
      });
      await fixture.report.execute({
        roomId: 'room-1',
        actorId: 'opponent',
        violatorSeatId: asSeatId('winner'),
        violationType: 'wrong-suit',
      });

      const decisions = savedDecisions(fixture);
      expect(decisions[0]).toEqual({
        seatId: 'winner',
        kind: 'play',
        card: 'A♥',
        legal: false,
      });
      expect(decisions[1]).toEqual({
        seatId: 'opponent',
        kind: 'chombo-report',
      });
      // Saves that follow inside the same report carry no decision.
      expect(decisions.slice(2).every((d) => d === null)).toBe(true);
      expect(fixture.game.getState().lastAction ?? null).toBeNull();
    } finally {
      await fixture.module.close();
    }
  });

  it('saves a declaration and a pass with their content', async () => {
    const fixture = await createGame(['A♠', 'K♠']);
    try {
      const state = fixture.game.getState();
      state.gamePhase = 'blow';
      state.blowState.currentHighestDeclaration = null;
      state.blowState.declarations = [];
      state.blowState.actionHistory = [];
      // Blow actions broadcast the room roster, which this fixture leaves empty.
      Object.assign(fixture.room, {
        players: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        lastActivityAt: new Date(),
      });
      const declared = await fixture.declare.execute({
        roomId: 'room-1',
        actorId: 'winner',
        declaration: { trumpType: 'herz', numberOfPairs: 6 },
      });
      expect(declared.success).toBe(true);
      const passed = await fixture.pass.execute({
        roomId: 'room-1',
        actorId: 'opponent',
      });
      expect(passed.success).toBe(true);
      const decisions = savedDecisions(fixture).filter(Boolean);
      expect(decisions).toEqual([
        {
          seatId: 'winner',
          kind: 'blow-declare',
          declaration: { trumpType: 'herz', numberOfPairs: 6 },
        },
        { seatId: 'opponent', kind: 'blow-pass' },
      ]);
    } finally {
      await fixture.module.close();
    }
  });

  it('marks a COM decision with the COM that made it', async () => {
    const fixture = await createGame(['A♠', 'K♠']);
    try {
      fixture.game.getState().players[0].isCOM = true;
      await fixture.play.execute({
        roomId: 'room-1',
        actorId: 'winner',
        card: 'A♠',
      });
      expect(savedDecisions(fixture)[0]).toEqual({
        seatId: 'winner',
        kind: 'play',
        card: 'A♠',
        legal: true,
        com: { level: 'normal', engine: 'rule', version: '1' },
      });
    } finally {
      await fixture.module.close();
    }
  });

  it('marks a COM blow with the COM the caller names', async () => {
    const fixture = await createGame(['A♠', 'K♠']);
    const com = { level: 'strong', engine: 'search', version: '1' } as const;
    try {
      const state = fixture.game.getState();
      state.gamePhase = 'blow';
      state.blowState.currentHighestDeclaration = null;
      state.blowState.declarations = [];
      state.blowState.actionHistory = [];
      state.players.forEach((player) => (player.isCOM = true));
      Object.assign(fixture.room, {
        players: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        lastActivityAt: new Date(),
      });
      await fixture.declare.execute({
        roomId: 'room-1',
        actorId: 'winner',
        declaration: { trumpType: 'herz', numberOfPairs: 6 },
        comDecisionSource: com,
      });
      await fixture.pass.execute({
        roomId: 'room-1',
        actorId: 'opponent',
        comDecisionSource: com,
      });
      expect(
        savedDecisions(fixture)
          .filter(Boolean)
          .map((decision) => decision?.com),
      ).toEqual([com, com]);
    } finally {
      await fixture.module.close();
    }
  });

  it('clears the decision even when the save fails', async () => {
    const fixture = await createGame(['A♠', 'K♠']);
    try {
      fixture.repository.update.mockRejectedValueOnce(new Error('conflict'));
      const result = await fixture.play.execute({
        roomId: 'room-1',
        actorId: 'winner',
        card: 'A♠',
      });
      expect(result.success).toBe(false);
      expect(fixture.game.getState().lastAction ?? null).toBeNull();
    } finally {
      await fixture.module.close();
    }
  });
});
