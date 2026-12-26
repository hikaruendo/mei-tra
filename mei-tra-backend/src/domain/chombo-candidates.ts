import type { ChomboViolation, GameState } from '../types/game.types';
import { asSeatId, type SeatId } from '../types/identity.types';

// A candidate stays reportable until someone reports it or it expires.
const isOpen = (candidate: ChomboViolation) =>
  !candidate.isExpired && !candidate.reportedBySeatId;

export function findActiveChomboCandidate(
  candidates: ChomboViolation[],
  violatorSeatId: SeatId,
  type: ChomboViolation['type'],
): ChomboViolation | undefined {
  return candidates.find(
    (candidate) =>
      candidate.violatorSeatId === violatorSeatId &&
      candidate.type === type &&
      isOpen(candidate),
  );
}

export function appendChomboCandidate(
  candidates: ChomboViolation[],
  candidate: ChomboViolation | null | undefined,
): ChomboViolation[] {
  if (
    !candidate ||
    findActiveChomboCandidate(
      candidates,
      candidate.violatorSeatId,
      candidate.type,
    )
  ) {
    return candidates;
  }
  return [...candidates, candidate];
}

/**
 * Whether a last tanzen is on the table and someone can still report it: the
 * violator has played the Joker as their last card, so everyone can see it,
 * and a human sits on the other team. COM seats need no such wait: they only
 * report a lone human, and do so as soon as the foul is made.
 */
export function isLastTanzenAwaitingReport(
  state: Pick<GameState, 'players' | 'playState'>,
): boolean {
  return (state.playState?.chomboViolations ?? []).some((candidate) => {
    if (candidate.type !== 'last-tanzen' || !isOpen(candidate)) return false;
    const violator = state.players.find(
      (player) => player.seatId === candidate.violatorSeatId,
    );
    return Boolean(
      violator &&
        violator.hand.length === 0 &&
        state.players.some(
          (player) => !player.isCOM && player.team !== violator.team,
        ),
    );
  });
}

/** From this field on, COM reports a Negri the human still has not placed. */
const COM_NEGRI_REPORT_FROM_FIELD = 5;

/**
 * The chombo a COM reports after a player's action. COM only reports when a
 * single human plays against COM seats, where nobody else would point the foul
 * out. Fouls older than the action are left alone: they were made while another
 * human could have reported them. A Negri still missing counts at any time.
 */
export function findChomboReportedByCom(
  state: Pick<GameState, 'players' | 'playState'>,
  actionStartedAt: number,
): {
  reporterSeatId: SeatId;
  violatorSeatId: SeatId;
  violationType: ChomboViolation['type'];
} | null {
  const humans = state.players.filter((player) => !player.isCOM);
  if (humans.length !== 1) return null;
  const [human] = humans;
  const reporter = state.players.find((player) => player.team !== human.team);
  if (!reporter) return null;

  const currentFieldNumber = (state.playState?.fields.length ?? 0) + 1;
  const candidate = (state.playState?.chomboViolations ?? []).find(
    (violation) =>
      violation.violatorSeatId === human.seatId &&
      isOpen(violation) &&
      (violation.type === 'negri-forget'
        ? currentFieldNumber >= COM_NEGRI_REPORT_FROM_FIELD
        : violation.timestamp >= actionStartedAt),
  );
  return candidate
    ? {
        reporterSeatId: asSeatId(reporter.seatId),
        violatorSeatId: candidate.violatorSeatId,
        violationType: candidate.type,
      }
    : null;
}
