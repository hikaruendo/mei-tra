import { maskHandsForViewer, payloadCarriesHands } from './hand-privacy';

const players = [
  { seatId: 'seat-a', userId: 'user-a', hand: ['A♠', '10♥'], isCOM: false },
  { seatId: 'seat-b', userId: 'user-b', hand: ['K♦'], isCOM: false },
  { seatId: 'seat-c', userId: undefined, hand: ['Q♣', 'J♣'], isCOM: true },
];

describe('maskHandsForViewer', () => {
  it('keeps only the viewer hand in a top-level player list', () => {
    expect(maskHandsForViewer(players, 'user-a').map((p) => p.hand)).toEqual([
      ['A♠', '10♥'],
      [''],
      ['', ''],
    ]);
  });

  it('masks players and room.players together', () => {
    const payload = {
      room: { id: 'room-1', players },
      players,
      latestMatchId: 'match-1',
    };
    const masked = maskHandsForViewer(payload, 'user-b');

    expect(masked.players.map((p) => p.hand)).toEqual([
      ['', ''],
      ['K♦'],
      ['', ''],
    ]);
    expect(masked.room.players.map((p) => p.hand)).toEqual([
      ['', ''],
      ['K♦'],
      ['', ''],
    ]);
    expect(masked.latestMatchId).toBe('match-1');
    expect(payload.players[0].hand).toEqual(['A♠', '10♥']);
  });

  it('masks a room on its own, as the join-room ack sends it', () => {
    const ack = maskHandsForViewer(
      { room: { id: 'room-1', players } },
      'user-a',
    );
    expect(ack.room.players.map((p) => p.hand)).toEqual([
      ['A♠', '10♥'],
      [''],
      ['', ''],
    ]);
  });

  it('shows only counts to a viewer without a seat', () => {
    const masked = maskHandsForViewer({ players }, undefined);
    expect(
      masked.players.every((p) => p.hand.every((card) => card === '')),
    ).toBe(true);
    expect(masked.players.map((p) => p.hand.length)).toEqual([2, 1, 2]);
  });

  it('does not reveal a COM seat to the user who used to sit there', () => {
    const replaced = [{ ...players[2], userId: 'user-c' }];
    expect(maskHandsForViewer(replaced, 'user-c')[0].hand).toEqual(['', '']);
  });

  it('leaves public reveals alone', () => {
    const broken = { seatId: 'seat-a', hand: ['A♠', '10♥'] };
    expect(payloadCarriesHands(broken)).toBe(false);
    expect(maskHandsForViewer(broken, undefined)).toBe(broken);
    const open = { declarerSeatId: 'seat-b', hand: ['K♦'], valid: true };
    expect(maskHandsForViewer(open, undefined)).toBe(open);
  });

  it('keeps revealedHands, which are public', () => {
    const payload = { players, revealedHands: { 'seat-b': ['K♦'] } };
    expect(maskHandsForViewer(payload, 'user-a').revealedHands).toEqual({
      'seat-b': ['K♦'],
    });
  });

  it('returns payloads without hands unchanged', () => {
    const lobby = { players: [{ seatId: 'seat-a', hand: [] }] };
    expect(payloadCarriesHands(lobby)).toBe(false);
    expect(maskHandsForViewer(lobby, 'user-a')).toBe(lobby);
    expect(maskHandsForViewer('seat-a', 'user-a')).toBe('seat-a');
  });
});
