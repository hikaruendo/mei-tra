import { gunzipSync } from 'zlib';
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
  it('does not train from pro, unfinished, legacy, failed or opted-out data', () => {
    const { match } = archiveFixture();
    expect(learningEligible(match, true, true)).toBe(true);
    expect(learningEligible({ ...match, mode: 'pro' }, true, true)).toBe(false);
    expect(
      learningEligible({ ...match, status: 'in_progress' }, true, true),
    ).toBe(false);
    expect(
      learningEligible({ ...match, validation_status: 'legacy' }, true, true),
    ).toBe(false);
    expect(learningEligible(match, false, true)).toBe(false);
  });
});
