import type { ArchivePayload } from '../../types/game-archive.types';
export function archiveFixture(): ArchivePayload {
  const id = '50000001-0000-4000-8000-000000000001';
  const seats = Array.from(
    { length: 4 },
    (_, i) => `2000000${i + 1}-0000-4000-8000-000000000001`,
  );
  const participants = seats.map((_, i) => ({
    id: `6000000${i + 1}-0000-4000-8000-000000000001`,
    user_id: i === 3 ? null : `1000000${i + 1}-0000-4000-8000-000000000001`,
    learning_consent: i === 3 ? null : true,
    seat_index: i,
    team: i % 2,
    controller_type: i === 3 ? 'com' : 'human',
    joined_at: '2026-12-08T00:00:00Z',
    left_at: null,
    started_match: true,
  }));
  const deck = ['♠', '♣', '♥', '♦']
    .flatMap((s) =>
      ['5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].map((r) => r + s),
    )
    .concat('JOKER');
  return {
    match: {
      id,
      mode: 'normal',
      status: 'completed',
      validation_status: 'pending',
      archive_operation: 'upload',
      archive_revision: 1,
      archived_through_seq: 0,
      pending_to_seq: 1,
      attempt_count: 0,
      started_at: '2026-12-08T00:00:00Z',
      completed_at: '2026-12-08T00:05:00Z',
      points_to_win: 5,
    },
    learningAllowed: true,
    participants,
    frames: [
      {
        sequence_no: 1,
        timestamp: '2026-12-08T00:00:00Z',
        action_type: 'state_committed',
        actor_participant_id: null,
        action_data: {
          roster: seats.map((s, i) => ({
            seatId: s,
            seatIndex: i,
            participantId: participants[i].id,
          })),
          state: {
            match_id: id,
            current_participant_id: participants[0].id,
            game_phase: 'blow',
            version: 0,
            round_number: 1,
            points_to_win: 5,
            state_data: {
              identitySchemaVersion: 2,
              deck,
              agari: deck[40],
              playerStates: Object.fromEntries(
                seats.map((s, i) => [
                  s,
                  {
                    hand: deck.slice(0, 40).filter((_, n) => n % 4 === i),
                    isPasser: false,
                    hasBroken: false,
                    hasRequiredBroken: false,
                  },
                ]),
              ),
            },
            team_scores: {
              '0': { play: 0, total: 0 },
              '1': { play: 0, total: 0 },
            },
          },
        },
      },
    ],
  };
}
