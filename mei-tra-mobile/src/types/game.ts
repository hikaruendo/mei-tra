import type {
  BlowStateContract,
  CompletedFieldContract,
  FieldContract,
  GameOverPayload,
  RoundSettlement,
  PlayerContract,
  TeamNames,
  TransportGamePhase,
  TransportTeamScores,
} from '@meitra/contracts/game';
import type { SeatId } from '@meitra/contracts/ids';
import type { GameMode, RoomContract } from '@meitra/contracts/room';

export type MobilePlayer = PlayerContract;
export type MobileRoom = RoomContract;

export interface MobileGameSnapshot {
  matchId?: string;
  roomId: string;
  players: MobilePlayer[];
  /** 自分の手札。players[].handCount は枚数だけ。 */
  ownHand: string[];
  /** 観戦者にだけ届く全席の手札。 */
  spectatorHands: Partial<Record<SeatId, string[]>>;
  gamePhase: TransportGamePhase;
  currentField: FieldContract | null;
  currentTurnSeatId: SeatId | null;
  blowState: BlowStateContract;
  teamScores: TransportTeamScores;
  roundSettlement?: RoundSettlement | null;
  youSeatId: SeatId | null;
  isSpectator: boolean;
  joinSeatOwnerIds?: (string | null)[];
  negriCard: string | null;
  negriSeatId: SeatId | null;
  revealedAgari: string | null;
  revealedHands?: Partial<Record<SeatId, string[]>>;
  openDeclared?: boolean;
  openResolved?: boolean;
  gameOver?: GameOverPayload | null;
  fields: CompletedFieldContract[];
  hostSeatId: SeatId | null;
  pointsToWin: number;
  gameMode?: GameMode;
  paused: boolean;
  disconnectedSeatIds: string[];
  idleSeatIds: string[];
  teamNames?: TeamNames;
}

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'resyncing'
  | 'connected';
