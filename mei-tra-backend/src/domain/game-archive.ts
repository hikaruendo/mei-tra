import { createHash } from 'crypto';
import { gzipSync } from 'zlib';
import type { ArchivePayload, ArchiveJob } from '../types/game-archive.types';

const KEYS = new Set(
  `match_id winning_team current_participant_id game_phase round_number points_to_win state_data team_scores team_score_records version identitySchemaVersion playerStates deck agari blowState playState pendingBrokenHandReveal gameOver roundSettlement chomboReport reporterSeatId violationType scorePending hand isPasser hasBroken hasRequiredBroken currentTrump currentHighestDeclaration declarations actionHistory lastPasserSeatId isRoundCancelled currentBlowIndex seatId team trumpType numberOfPairs timestamp type currentField cards playedBySeatIds baseCard baseSuit dealerSeatId declaredSuit isComplete negriCard negriSeatId neguri fields lastWinnerSeatId winnerSeatId winnerTeam openDeclared openDeclarerSeatId revealedHands openResolved fieldCheckpoint roundNumber fieldIndex attemptId currentSeatId handsBySeatId chomboViolations chomboRoundNumber violatorSeatId reportedBySeatId isExpired handSnapshot startedAt winningTeam finalScores play total points score settledRoundNumber declaringTeam success scoreDelta bidFulfilled result awardedTeam reasonCode kind declaredPairs playedFieldsWon awardedUnplayedFields wonFields calculatedPoints pointsAwarded lastAction card declaration legal com level engine 0 1`.split(
    ' ',
  ),
);
const OMIT = new Set([
  'reason',
  'winner',
  'created_at',
  'updated_at',
  'name',
  'playerName',
  'playerNames',
  'reporterName',
  'violatorName',
  'displayName',
  'userId',
  'user_id',
  'socketId',
  'roomId',
  'teamNames',
]);
const WORDS = new Set([
  '',
  'waiting',
  'deal',
  'blow',
  'play',
  'round-end',
  'tra',
  'herz',
  'daiya',
  'club',
  'zuppe',
  'declare',
  'pass',
  'negri-forget',
  'wrong-suit',
  'four-jack',
  'last-tanzen',
  '♠',
  '♣',
  '♥',
  '♦',
  'spade',
  'club',
  'heart',
  'diamond',
  'normal',
  'pro',
  'open',
  'chombo-correct',
  'chombo-incorrect',
  'failed-open',
  'blow-declare',
  'blow-pass',
  'negri',
  'base-suit',
  'broken-reveal',
  'chombo-report',
  'rule',
  'strong',
  'search',
]);
const CARD = /^(?:(?:[5-9]|10|J|Q|K|A)[♠♣♥♦]|JOKER)$/;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** The version of the COM that made a decision, e.g. lastAction.com.version. */
const ENGINE_VERSION = /^\d{1,4}(?:\.\d{1,4}){0,2}$/;
export const ARCHIVE_SCHEMA_VERSION = 2;
export const archiveHash = (data: Buffer | string): string =>
  createHash('sha256').update(data).digest('hex');
export function archivePrefix(id: string): string {
  if (!UUID.test(id)) throw new Error('invalid_archive_match_id');
  return `matches/${id}/`;
}
/** Fail closed on unrecognized game fields/strings; do not serialize arbitrary state JSON. */
export function buildArchiveChunk(payload: ArchivePayload): {
  body: Buffer;
  missing: number[];
  valid: boolean;
} {
  const { match, frames } = payload;
  const expectedTo = match.pending_to_seq ?? match.archived_through_seq;
  if (
    !Number.isSafeInteger(expectedTo) ||
    expectedTo <= match.archived_through_seq ||
    expectedTo - match.archived_through_seq > 250
  )
    throw new Error('archive_invalid_range');
  const participantIds = new Set(payload.participants.map((p) => p.id));
  const seen = new Set<number>();
  const records: unknown[] = [];
  let previous: Record<string, unknown> | undefined;
  let valid =
    match.validation_status !== 'legacy' &&
    match.validation_status !== 'failed';
  for (const frame of frames) {
    if (
      !Number.isSafeInteger(frame.sequence_no) ||
      frame.sequence_no <= match.archived_through_seq ||
      frame.sequence_no > expectedTo ||
      seen.has(frame.sequence_no)
    )
      throw new Error('archive_duplicate_or_invalid_sequence');
    if (seen.size && frame.sequence_no <= Math.max(...seen))
      throw new Error('archive_out_of_order_sequence');
    seen.add(frame.sequence_no);
    if (
      frame.actor_participant_id !== null &&
      !participantIds.has(frame.actor_participant_id)
    )
      throw new Error('archive_unknown_actor');
    const roster = frame.action_data.roster ?? [];
    const aliases = new Map(
      roster.map((r) => [r.seatId, `seat:${r.seatIndex}`]),
    );
    if (
      roster.length !== 4 ||
      new Set(roster.map((r) => r.seatIndex)).size !== 4
    )
      valid = false;
    const sanitize = (value: unknown, key = ''): unknown => {
      if (
        value === null ||
        typeof value === 'boolean' ||
        typeof value === 'number'
      )
        return value;
      if (typeof value === 'string') {
        if (aliases.has(value)) return aliases.get(value);
        if (
          value === match.id ||
          participantIds.has(value) ||
          CARD.test(value) ||
          WORDS.has(value)
        )
          return value;
        if (key === 'version' && ENGINE_VERSION.test(value)) return value;
        if (key === 'attemptId')
          return `attempt:${archiveHash(match.id + value).slice(0, 20)}`;
        if (
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
            value,
          )
        )
          return value;
        throw new Error('archive_unsupported_string');
      }
      if (Array.isArray(value)) return value.map((v) => sanitize(v, key));
      if (typeof value === 'object' && value) {
        return Object.fromEntries(
          Object.entries(value).flatMap(([k, v]) => {
            if (OMIT.has(k)) return [];
            if (!KEYS.has(k) && !aliases.has(k))
              throw new Error('archive_unsupported_field');
            return [[aliases.get(k) ?? k, sanitize(v, k)]];
          }),
        );
      }
      throw new Error('archive_unsupported_value');
    };
    if (!frame.action_data.state) {
      valid = false;
      records.push({
        schema_version: ARCHIVE_SCHEMA_VERSION,
        match_id: match.id,
        sequence_no: frame.sequence_no,
        legacy: true,
      });
      continue;
    }
    const state = sanitize(frame.action_data.state) as Record<string, unknown>;
    if (state.version !== frame.sequence_no - 1 || state.match_id !== match.id)
      valid = false;
    const data = state.state_data as Record<string, unknown>;
    const prevData = previous?.state_data as
      | Record<string, unknown>
      | undefined;
    const redeal =
      !previous || JSON.stringify(data.deck) !== JSON.stringify(prevData?.deck);
    if (
      frame.sequence_no === 1 ||
      state.game_phase === 'blow' ||
      (redeal && previous !== undefined)
    ) {
      const deck = data.deck as unknown[] | undefined;
      const hands = Object.values(
        (data.playerStates ?? {}) as Record<string, { hand: unknown[] }>,
      ).flatMap((p) => p.hand ?? []);
      if (
        deck?.length !== 41 ||
        new Set(deck).size !== 41 ||
        hands.length !== 40 ||
        new Set(hands).size !== 40 ||
        !hands.every((c) => deck.includes(c)) ||
        hands.includes(data.agari) ||
        !deck.includes(data.agari)
      )
        valid = false;
    }
    const delta = previous
      ? Object.fromEntries(
          Object.entries(state).filter(
            ([k, v]) => JSON.stringify(v) !== JSON.stringify(previous?.[k]),
          ),
        )
      : state;
    const encoded = redeal ? { snapshot: state } : { delta };
    // Reconstruction must equal the redacted authoritative snapshot byte-for-byte.
    const reconstructed = redeal ? state : { ...previous, ...delta };
    if (JSON.stringify(reconstructed) !== JSON.stringify(state))
      throw new Error('archive_reconstruction_failed');
    records.push({
      schema_version: ARCHIVE_SCHEMA_VERSION,
      match_id: match.id,
      sequence_no: frame.sequence_no,
      actor_participant_id: frame.actor_participant_id,
      timestamp: frame.timestamp,
      ...encoded,
      state_sha256: archiveHash(JSON.stringify(state)),
    });
    previous = state;
  }
  const missing: number[] = [];
  for (let n = match.archived_through_seq + 1; n <= expectedTo; n++)
    if (!seen.has(n)) missing.push(n);
  return {
    body: gzipSync(
      Buffer.from(
        JSON.stringify({
          schema_version: ARCHIVE_SCHEMA_VERSION,
          match_id: match.id,
          from: match.archived_through_seq + 1,
          to: expectedTo,
          mode: match.mode,
          points_to_win: match.points_to_win ?? null,
          participants: payload.participants.map((p) => ({
            id: p.id,
            user_id: archiveUserId(p.user_id),
            learning_consent: p.learning_consent ?? null,
            seat_index: p.seat_index,
            team: p.team,
            controller_type: p.controller_type,
            joined_at: p.joined_at,
            left_at: p.left_at,
            started_match: p.started_match,
          })),
          records,
        }),
      ),
    ),
    missing,
    valid: valid && missing.length === 0,
  };
}
function archiveUserId(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!UUID.test(value)) throw new Error('archive_unsupported_user_id');
  return value;
}
export function learningEligible(
  job: ArchiveJob,
  allowed: boolean,
  valid: boolean,
): boolean {
  return (
    allowed &&
    valid &&
    job.status === 'completed' &&
    job.validation_status !== 'legacy' &&
    job.validation_status !== 'failed'
  );
}
