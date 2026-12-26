import {
  findChomboReportedByCom,
  isLastTanzenAwaitingReport,
} from './chombo-candidates';
import { asSeatId } from '../types/identity.types';
import type {
  ChomboViolation,
  DomainPlayer,
  GameState,
} from '../types/game.types';

const player = (
  seatId: string,
  team: 0 | 1,
  overrides: Partial<DomainPlayer> = {},
): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  team,
  hand: [],
  isPasser: false,
  ...overrides,
});

const lastTanzen = (
  overrides: Partial<ChomboViolation> = {},
): ChomboViolation => ({
  type: 'last-tanzen',
  violatorSeatId: asSeatId('violator'),
  timestamp: 1,
  reportedBySeatId: null,
  isExpired: false,
  ...overrides,
});

const tableState = ({
  players = [player('violator', 0), player('rival', 1)],
  candidates = [lastTanzen()],
}: {
  players?: DomainPlayer[];
  candidates?: ChomboViolation[];
} = {}) =>
  ({
    players,
    playState: { chomboViolations: candidates },
  }) as unknown as Pick<GameState, 'players' | 'playState'>;

describe('isLastTanzenAwaitingReport', () => {
  it('holds once the violator has played the Joker and a human can report it', () => {
    expect(isLastTanzenAwaitingReport(tableState())).toBe(true);
  });

  it('waits for the Joker to leave the violator hand', () => {
    const state = tableState({
      players: [player('violator', 0, { hand: ['JOKER'] }), player('rival', 1)],
    });
    expect(isLastTanzenAwaitingReport(state)).toBe(false);
  });

  it('skips a last tanzen that only COM seats could report', () => {
    const state = tableState({
      players: [
        player('violator', 0),
        player('partner', 0),
        player('rival', 1, { isCOM: true }),
        player('second-rival', 1, { isCOM: true }),
      ],
    });
    expect(isLastTanzenAwaitingReport(state)).toBe(false);
  });

  it('skips a last tanzen already reported or expired', () => {
    expect(
      isLastTanzenAwaitingReport(
        tableState({
          candidates: [lastTanzen({ reportedBySeatId: asSeatId('rival') })],
        }),
      ),
    ).toBe(false);
    expect(
      isLastTanzenAwaitingReport(
        tableState({ candidates: [lastTanzen({ isExpired: true })] }),
      ),
    ).toBe(false);
  });

  it('ignores other violations', () => {
    expect(
      isLastTanzenAwaitingReport(
        tableState({ candidates: [lastTanzen({ type: 'wrong-suit' })] }),
      ),
    ).toBe(false);
    expect(isLastTanzenAwaitingReport(tableState({ candidates: [] }))).toBe(
      false,
    );
  });
});

describe('findChomboReportedByCom', () => {
  const com = { isCOM: true };
  const soloTable = (
    type: ChomboViolation['type'],
    completedFields = 0,
    overrides: { partner?: Partial<DomainPlayer> } = {},
  ) =>
    ({
      players: [
        player('violator', 0),
        player('rival', 1, com),
        player('partner', 0, overrides.partner ?? com),
        player('second-rival', 1, com),
      ],
      playState: {
        chomboViolations: [lastTanzen({ type })],
        fields: Array.from({ length: completedFields }, () => ({})),
      },
    }) as unknown as Pick<GameState, 'players' | 'playState'>;

  it.each(['wrong-suit', 'four-jack', 'last-tanzen'] as const)(
    'reports %s from the other team at once',
    (type) => {
      expect(findChomboReportedByCom(soloTable(type), 1)).toEqual({
        reporterSeatId: 'rival',
        violatorSeatId: 'violator',
        violationType: type,
      });
    },
  );

  it('waits for the fifth field to report a forgotten Negri', () => {
    expect(findChomboReportedByCom(soloTable('negri-forget', 3), 1)).toBeNull();
    expect(findChomboReportedByCom(soloTable('negri-forget', 4), 1)).toEqual(
      expect.objectContaining({ violationType: 'negri-forget' }),
    );
  });

  it('reports another foul while a forgotten Negri is still waiting', () => {
    const state = soloTable('negri-forget');
    state.playState!.chomboViolations!.push(lastTanzen({ type: 'wrong-suit' }));
    expect(findChomboReportedByCom(state, 1)?.violationType).toBe('wrong-suit');
  });

  it('stays quiet when a second human is seated', () => {
    expect(
      findChomboReportedByCom(soloTable('wrong-suit', 0, { partner: {} }), 1),
    ).toBeNull();
  });

  it('ignores a foul left open by a seat COM has taken over', () => {
    const state = soloTable('wrong-suit');
    state.playState!.chomboViolations = [
      lastTanzen({ type: 'wrong-suit', violatorSeatId: asSeatId('rival') }),
    ];
    expect(findChomboReportedByCom(state, 1)).toBeNull();
  });

  it('leaves alone a foul older than the action', () => {
    expect(findChomboReportedByCom(soloTable('wrong-suit'), 2)).toBeNull();
    expect(
      findChomboReportedByCom(soloTable('negri-forget', 4), 2)?.violationType,
    ).toBe('negri-forget');
  });
});
