import { gunzipSync } from 'zlib';
import type { RoundSettlement } from '@contracts/game';
import { asSeatId } from '../types/identity.types';
import type { Json } from '../types/database.generated.types';
import {
  archiveHash,
  buildArchiveChunk,
  learningEligible,
} from './game-archive';
import { archiveFixture } from './__fixtures__/game-archive.fixture';

describe('private game archive format', () => {
  it('exports full initial state, controller intervals and same-match aliases without identities', () => {
    const payload = archiveFixture();
    payload.frames[0].action_data.state!.state_data = {
      ...(payload.frames[0].action_data.state!.state_data as object),
      playerNames: { 'secret-seat': 'Secret Person' },
      teamNames: { '0': 'Private name' },
    };
    const result = buildArchiveChunk(payload);
    const text = gunzipSync(result.body).toString();
    expect(result.valid).toBe(true);
    expect(result.missing).toEqual([]);
    expect(text).not.toContain('Secret');
    expect(text).not.toContain('Private name');
    expect(text).not.toContain(payload.frames[0].action_data.roster![0].seatId);
    expect(JSON.parse(text).participants[3].controller_type).toBe('com');
    expect(
      JSON.parse(text).records[0].snapshot.state_data.playerStates['seat:0']
        .hand,
    ).toHaveLength(10);
  });
  it('retains the canonical winner and scores in a terminal frame without gameOver JSON', () => {
    const payload = archiveFixture();
    const state = payload.frames[0].action_data.state!;
    state.winning_team = 1;
    state.team_scores = { 0: { play: 0, total: 3 }, 1: { play: 0, total: 8 } };
    const result = buildArchiveChunk(payload);
    const chunk = JSON.parse(gunzipSync(result.body).toString()) as {
      records: Array<{
        snapshot: {
          winning_team: number;
          team_scores: unknown;
          state_data: Record<string, unknown>;
        };
      }>;
    };
    expect(result.valid).toBe(true);
    expect(chunk.records[0].snapshot.winning_team).toBe(1);
    expect(chunk.records[0].snapshot.team_scores).toEqual(state.team_scores);
    expect(chunk.records[0].snapshot.state_data).not.toHaveProperty('gameOver');
  });
  it('marks missing final frames invalid rather than silently certifying the available prefix', () => {
    const payload = archiveFixture();
    payload.match.pending_to_seq = 2;
    const result = buildArchiveChunk(payload);
    expect(result.valid).toBe(false);
    expect(result.missing).toEqual([2]);
  });
  describe.each(['chombo-correct', 'chombo-incorrect'] as const)(
    '%s',
    (kind) => {
      it.each([
        'negri-forget',
        'wrong-suit',
        'four-jack',
        'last-tanzen',
      ] as const)(
        'archives %s without names or raw seat IDs',
        (violationType) => {
          const payload = archiveFixture();
          const state = payload.frames[0].action_data.state!;
          const [reporter, violator] = payload.frames[0].action_data.roster!;
          const settlement: RoundSettlement = {
            kind,
            roundNumber: 1,
            awardedTeam: 1,
            pointsAwarded: 5,
            scorePending: true,
            chomboReport: {
              reporterSeatId: asSeatId(reporter.seatId),
              violatorSeatId: asSeatId(violator.seatId),
              violationType,
              reporterName: '非公開の指摘者',
              violatorName: '非公開の対象者',
            },
          };
          state.game_phase = 'round-end';
          state.state_data = {
            ...(state.state_data as object),
            roundSettlement: settlement,
          };
          const confirmed = structuredClone(payload.frames[0]);
          confirmed.sequence_no = 2;
          confirmed.action_data.state!.version = 1;
          confirmed.action_data.state!.state_data = {
            ...(state.state_data as object),
            roundSettlement: { ...settlement, scorePending: false },
          };
          payload.frames.push(confirmed);
          payload.match.pending_to_seq = 2;

          const result = buildArchiveChunk(payload);
          const text = gunzipSync(result.body).toString();
          const chunk = JSON.parse(text) as {
            records: {
              snapshot: {
                state_data: { roundSettlement: { chomboReport: unknown } };
              };
              delta: {
                state_data: { roundSettlement: { chomboReport: unknown } };
              };
            }[];
          };
          const expected = {
            reporterSeatId: 'seat:0',
            violatorSeatId: 'seat:1',
            violationType,
          };
          expect(result.valid).toBe(true);
          expect(result.missing).toEqual([]);
          expect(
            chunk.records[0].snapshot.state_data.roundSettlement.chomboReport,
          ).toEqual(expected);
          expect(
            chunk.records[1].delta.state_data.roundSettlement.chomboReport,
          ).toEqual(expected);
          expect(text).not.toContain('reporterName');
          expect(text).not.toContain('violatorName');
          expect(text).not.toContain('非公開');
          expect(text).not.toContain(reporter.seatId);
          expect(text).not.toContain(violator.seatId);
        },
      );
    },
  );
  it('validates redeal hands when a new archive chunk starts in bidding', () => {
    const p = archiveFixture();
    p.match.archived_through_seq = 1;
    p.match.pending_to_seq = 2;
    p.frames[0].sequence_no = 2;
    p.frames[0].action_data.state!.version = 1;
    const data = p.frames[0].action_data.state!.state_data as {
      playerStates: Record<string, { hand: string[] }>;
    };
    Object.values(data.playerStates)[0].hand.pop();
    expect(buildArchiveChunk(p).valid).toBe(false);
  });
  it('rejects duplicates, reordering and unknown actor references', () => {
    const p = archiveFixture();
    p.frames.push(p.frames[0]);
    expect(() => buildArchiveChunk(p)).toThrow('sequence');
    p.frames = [{ ...p.frames[0], actor_participant_id: 'unrelated-user' }];
    expect(() => buildArchiveChunk(p)).toThrow('unknown_actor');
  });
  it('fails closed on unexpected state fields and account UUIDs', () => {
    const p = archiveFixture();
    p.frames[0].action_data.state!.state_data = {
      unexpectedField: 'do not export',
    };
    expect(() => buildArchiveChunk(p)).toThrow('unsupported_field');
    p.frames[0].action_data.state!.state_data = {
      agari: '10000001-0000-4000-8000-000000000001',
    };
    expect(() => buildArchiveChunk(p)).toThrow('unsupported_string');
  });
  it('preserves redeals as full snapshots and other changes as reconstructable deltas', () => {
    const p = archiveFixture();
    p.match.pending_to_seq = 2;
    const second = structuredClone(p.frames[0]);
    second.sequence_no = 2;
    second.action_data.state!.version = 1;
    second.action_data.state!.game_phase = 'play';
    p.frames.push(second);
    const result = buildArchiveChunk(p);
    const rows = (
      JSON.parse(gunzipSync(result.body).toString()) as {
        records: {
          snapshot: Record<string, unknown>;
          delta: Record<string, unknown>;
          state_sha256: string;
        }[];
      }
    ).records;
    expect(result.valid).toBe(true);
    expect(rows[1].delta.game_phase).toBe('play');
    expect(
      archiveHash(JSON.stringify({ ...rows[0].snapshot, ...rows[1].delta })),
    ).toBe(rows[1].state_sha256);
  });
  it('preserves completed field winners as canonical seat aliases', () => {
    const p = archiveFixture();
    p.frames[0].action_data.state!.state_data = {
      ...(p.frames[0].action_data.state!.state_data as Record<string, unknown>),
      playState: {
        fields: [
          {
            winnerSeatId: p.frames[0].action_data.roster![0].seatId,
            winnerTeam: 0,
          },
        ],
      },
    } as (typeof p.frames)[0]['action_data']['state'];
    const body = gunzipSync(buildArchiveChunk(p).body).toString();
    expect(body).toContain('"winnerSeatId":"seat:0"');
    expect(body).toContain('"winnerTeam":0');
  });
  it('writes schema 2 with match settings, participant consent and decisions', () => {
    const p = archiveFixture();
    p.match.mode = 'pro';
    p.match.pending_to_seq = 4;
    const [first, , , comSeat] = p.frames[0].action_data.roster!;
    const withDecision = (
      sequence: number,
      lastAction: Record<string, unknown>,
    ) => {
      const frame = structuredClone(p.frames[0]);
      frame.sequence_no = sequence;
      frame.action_data.state!.version = sequence - 1;
      frame.action_data.state!.state_data = {
        ...(p.frames[0].action_data.state!.state_data as object),
        lastAction,
      } as Json;
      return frame;
    };
    p.frames.push(
      withDecision(2, {
        seatId: first.seatId,
        kind: 'play',
        card: 'A♠',
        legal: false,
      }),
      withDecision(3, {
        seatId: comSeat.seatId,
        kind: 'blow-declare',
        declaration: { trumpType: 'herz', numberOfPairs: 6 },
        com: { level: 'normal', engine: 'rule', version: '1' },
      }),
      withDecision(4, {
        seatId: comSeat.seatId,
        kind: 'play',
        card: 'K♥',
        legal: true,
        com: { level: 'strong', engine: 'search', version: '1' },
      }),
    );

    const result = buildArchiveChunk(p);
    const chunk = JSON.parse(gunzipSync(result.body).toString()) as {
      schema_version: number;
      mode: string;
      points_to_win: number;
      participants: { user_id: string | null; learning_consent: unknown }[];
      records: {
        schema_version: number;
        delta: { state_data: { lastAction: unknown } };
      }[];
    };
    expect(result.valid).toBe(true);
    expect(chunk.schema_version).toBe(2);
    expect(chunk.records.every((r) => r.schema_version === 2)).toBe(true);
    expect(chunk.mode).toBe('pro');
    expect(chunk.points_to_win).toBe(5);
    expect(chunk.participants[0]).toMatchObject({
      user_id: p.participants[0].user_id,
      learning_consent: true,
    });
    expect(chunk.participants[3]).toMatchObject({
      user_id: null,
      learning_consent: null,
    });
    expect(chunk.records[1].delta.state_data.lastAction).toEqual({
      seatId: 'seat:0',
      kind: 'play',
      card: 'A♠',
      legal: false,
    });
    expect(chunk.records[2].delta.state_data.lastAction).toEqual({
      seatId: 'seat:3',
      kind: 'blow-declare',
      declaration: { trumpType: 'herz', numberOfPairs: 6 },
      com: { level: 'normal', engine: 'rule', version: '1' },
    });
    expect(chunk.records[3].delta.state_data.lastAction).toMatchObject({
      com: { level: 'strong', engine: 'search', version: '1' },
    });
  });
  it.each([
    ['an unknown decision key', { kind: 'play', note: 'free text' }, 'field'],
    ['an unknown decision kind', { kind: 'resign' }, 'string'],
    ['an unknown COM key', { kind: 'play', com: { model: 'x' } }, 'field'],
    [
      'a free-text COM version',
      { kind: 'play', com: { version: 'v1 beta' } },
      'string',
    ],
  ])('fails closed on %s', (_label, lastAction, reason) => {
    const p = archiveFixture();
    p.frames[0].action_data.state!.state_data = {
      ...(p.frames[0].action_data.state!.state_data as object),
      lastAction,
    } as Json;
    expect(() => buildArchiveChunk(p)).toThrow(`archive_unsupported_${reason}`);
  });
  it('fails closed on a participant user ID that is not a UUID', () => {
    const p = archiveFixture();
    p.participants[0].user_id = 'someone@example.com';
    expect(() => buildArchiveChunk(p)).toThrow('archive_unsupported_user_id');
  });
  it('trains from pro and normal matches, but not unfinished, legacy, failed or opted-out data', () => {
    const { match } = archiveFixture();
    expect(learningEligible(match, true, true)).toBe(true);
    expect(learningEligible({ ...match, mode: 'pro' }, true, true)).toBe(true);
    expect(
      learningEligible({ ...match, status: 'in_progress' }, true, true),
    ).toBe(false);
    expect(
      learningEligible({ ...match, validation_status: 'legacy' }, true, true),
    ).toBe(false);
    expect(learningEligible(match, false, true)).toBe(false);
  });
});
