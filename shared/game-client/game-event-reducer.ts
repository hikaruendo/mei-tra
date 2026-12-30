import type {
  BlowStateContract,
  BlowUpdatedPayload,
  BrokenHandRevealedPayload,
  BrokenPayload,
  CardPlayedPayload,
  ChomboResolvedPayload,
  OpenDeclaredPayload,
  CompletedFieldContract,
  FieldCompletePayload,
  FieldContract,
  GameStartedPayload,
  GameStatePayload,
  HandUpdatedPayload,
  NewRoundStartedPayload,
  PlayerContract,
  PlaySetupCompletePayload,
  RevealAgariPayload,
  RoundCancelledPayload,
  RoundResultsPayload,
  RoundSettlement,
  TransportGamePhase,
  TransportTeamScores,
  UpdatePhasePayload,
  UpdateTurnPayload,
} from '@meitra/contracts/game';
import type { SeatId } from '@meitra/contracts/ids';
import { completedFieldKey } from './completed-field';

export interface GameEventState {
  players: PlayerContract[];
  /** 自分の手札。他の席は players[].handCount で枚数だけ分かる。 */
  ownHand: string[];
  /** 観戦しているときだけ入る、全席の手札。 */
  spectatorHands: Partial<Record<SeatId, string[]>>;
  gamePhase: TransportGamePhase;
  currentTurnSeatId: SeatId | null;
  currentField: FieldContract | null;
  blowState: BlowStateContract;
  teamScores: TransportTeamScores;
  roundSettlement: RoundSettlement | null;
  negriCard: string | null;
  negriSeatId: SeatId | null;
  revealedAgari: string | null;
  revealedHands: Partial<Record<SeatId, string[]>>;
  openDeclared: boolean;
  openResolved: boolean;
  gameOver: GameStatePayload['gameOver'];
  fields: CompletedFieldContract[];
}

export type GameServerEvent =
  | { type: 'update-phase'; payload: UpdatePhasePayload }
  | { type: 'update-turn'; payload: UpdateTurnPayload }
  | { type: 'blow-updated'; payload: BlowUpdatedPayload }
  | { type: 'broken-hand-revealed'; payload: BrokenHandRevealedPayload }
  | { type: 'hand-updated'; payload: HandUpdatedPayload }
  | { type: 'broken'; payload: BrokenPayload }
  | { type: 'round-cancelled'; payload: RoundCancelledPayload }
  | { type: 'reveal-agari'; payload: RevealAgariPayload }
  | { type: 'play-setup-complete'; payload: PlaySetupCompletePayload }
  | { type: 'card-played'; payload: CardPlayedPayload }
  | { type: 'chombo-resolved'; payload: ChomboResolvedPayload }
  | { type: 'open-declared'; payload: OpenDeclaredPayload }
  | { type: 'field-updated'; payload: FieldContract }
  | { type: 'field-complete'; payload: FieldCompletePayload }
  | { type: 'round-results'; payload: RoundResultsPayload }
  | { type: 'new-round-started'; payload: NewRoundStartedPayload };

export const createEmptyBlowState = (): BlowStateContract => ({
  currentTrump: null,
  currentHighestDeclaration: null,
  declarations: [],
  actionHistory: [],
  lastPasserSeatId: null,
  isRoundCancelled: false,
  currentBlowIndex: 0,
});

export const createEmptyGameEventState = (): GameEventState => ({
  players: [],
  ownHand: [],
  spectatorHands: {},
  gamePhase: null,
  currentTurnSeatId: null,
  currentField: null,
  blowState: createEmptyBlowState(),
  teamScores: {
    0: { play: 0, total: 0 },
    1: { play: 0, total: 0 },
  },
  roundSettlement: null,
  negriCard: null,
  negriSeatId: null,
  revealedAgari: null,
  revealedHands: {},
  openDeclared: false,
  openResolved: false,
  gameOver: null,
  fields: [],
});

/** アガリを見せるのは、ネグリ・オープン・札のどれかが出るまで。 */
export const canShowAgari = ({
  negriCard,
  openDeclared,
  currentField,
  fields,
}: Pick<GameEventState, 'negriCard' | 'currentField' | 'fields'> & {
  openDeclared?: boolean;
}): boolean =>
  !negriCard &&
  !openDeclared &&
  fields.length === 0 &&
  (currentField?.cards.length ?? 0) === 0;

export const createGameEventStateFromSnapshot = (
  payload: GameStatePayload,
): GameEventState => {
  return {
    players: payload.players,
    ownHand: payload.yourHand ?? [],
    spectatorHands: payload.spectatorHands ?? {},
    gamePhase: payload.gamePhase,
    currentTurnSeatId: payload.currentTurnSeatId,
    currentField: payload.currentField,
    blowState: payload.blowState,
    teamScores: payload.teamScores,
    roundSettlement: payload.roundSettlement ?? null,
    negriCard: payload.negriCard,
    negriSeatId: payload.negriSeatId,
    revealedAgari: payload.revealedAgari ?? null,
    revealedHands: payload.revealedHands ?? {},
    openDeclared: payload.openDeclared ?? false,
    openResolved: payload.openResolved ?? false,
    gameOver: payload.gameOver ?? null,
    fields: dedupeCompletedFields(payload.fields),
  };
};

export const createGameEventStateFromStartedGame = (
  payload: GameStartedPayload,
): GameEventState => ({
  ...createEmptyGameEventState(),
  players: payload.players,
  gamePhase: 'blow',
});

export const dedupeCompletedFields = (
  fields: CompletedFieldContract[],
): CompletedFieldContract[] => {
  const seen = new Set<string>();
  return fields.filter((field) => {
    const key = completedFieldKey(field);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

const createEmptyField = (dealerSeatId: SeatId): FieldContract => ({
  cards: [],
  playedBySeatIds: [],
  baseCard: '',
  dealerSeatId,
  isComplete: false,
});

export const reduceGameEvent = (
  state: GameEventState,
  event: GameServerEvent,
): GameEventState => {
  switch (event.type) {
    case 'update-phase': {
      const { phase, scores, currentHighestDeclaration } = event.payload;
      const highest = currentHighestDeclaration
        ? currentHighestDeclaration
        : state.blowState.currentHighestDeclaration;
      return {
        ...state,
        gamePhase: phase,
        teamScores: scores,
        blowState: {
          ...state.blowState,
          currentTrump: phase === 'play' ? (highest?.trumpType ?? null) : null,
          currentHighestDeclaration: highest,
        },
      };
    }
    case 'update-turn': {
      return {
        ...state,
        currentTurnSeatId: event.payload,
      };
    }
    case 'blow-updated': {
      const lastPasserSeatId = event.payload.lastPasserSeatId;
      return {
        ...state,
        blowState: {
          ...state.blowState,
          declarations: event.payload.declarations,
          actionHistory: event.payload.actionHistory ?? [],
          currentHighestDeclaration: event.payload.currentHighest ?? null,
          lastPasserSeatId,
        },
      };
    }
    case 'broken-hand-revealed': {
      return {
        ...state,
        revealedHands: {
          ...state.revealedHands,
          [event.payload.seatId]: [...event.payload.hand],
        },
      };
    }
    case 'hand-updated': {
      return { ...state, ownHand: event.payload.hand };
    }
    case 'broken': {
      return {
        ...state,
        players: event.payload.players,
        gamePhase: event.payload.gamePhase ?? 'blow',
        currentTurnSeatId: event.payload.nextSeatId,
        currentField: null,
        blowState: createEmptyBlowState(),
        negriCard: null,
        negriSeatId: null,
        revealedAgari: null,
        revealedHands: {},
        openDeclared: false,
        openResolved: false,
        fields: [],
      };
    }
    case 'round-cancelled': {
      const currentTurnSeatId = event.payload.nextDealerSeatId;
      return {
        ...state,
        players: event.payload.players,
        gamePhase: 'blow',
        currentTurnSeatId,
        currentField: null,
        blowState: {
          ...createEmptyBlowState(),
          currentTrump: event.payload.currentTrump ?? null,
          currentHighestDeclaration: event.payload.currentHighestDeclaration
            ? event.payload.currentHighestDeclaration
            : null,
          declarations: event.payload.blowDeclarations ?? [],
          actionHistory: event.payload.actionHistory ?? [],
        },
        negriCard: null,
        negriSeatId: null,
        revealedAgari: null,
        revealedHands: {},
        openDeclared: false,
        openResolved: false,
        fields: [],
      };
    }
    case 'reveal-agari': {
      // The server also sends this seconds after the play phase starts, so it
      // can arrive once the play has already begun.
      if (!canShowAgari(state)) return state;
      return { ...state, revealedAgari: event.payload.agari };
    }
    case 'play-setup-complete': {
      const startingSeatId = event.payload.startingSeatId;
      // The hand is left alone on purpose. SelectNegriUseCase is the only
      // producer of this event and it always emits the players and the
      // owner's hand-updated immediately before it, with the negri card
      // already removed. Trimming the hand a second time here only gave a
      // stale copy a way to overwrite that fresh one.
      return {
        ...state,
        currentTurnSeatId: startingSeatId,
        negriCard: event.payload.negriCard,
        negriSeatId: event.payload.negriSeatId,
        revealedAgari: null,
        openDeclared: false,
        openResolved: false,
        blowState: {
          ...state.blowState,
          currentTrump:
            state.blowState.currentHighestDeclaration?.trumpType ?? null,
        },
      };
    }
    case 'open-declared': {
      return {
        ...state,
        revealedAgari: null,
        openDeclared: true,
        openResolved: event.payload.valid,
        revealedHands: {
          ...state.revealedHands,
          [event.payload.declarerSeatId]: [...event.payload.hand],
        },
      };
    }
    case 'chombo-resolved': {
      return { ...state, teamScores: event.payload.scores };
    }
    case 'card-played': {
      const { seatId, card } = event.payload;
      const revealedHand = state.revealedHands[seatId];
      const spectatorHand = state.spectatorHands[seatId];
      // カードは1組に1枚ずつなので、出たカードを手札から外せば済む。
      // hand-updated が後から届いても、出したカードが場と手札の両方に見えない。
      return {
        ...state,
        players: event.payload.players,
        ownHand: state.ownHand.includes(card)
          ? state.ownHand.filter((held) => held !== card)
          : state.ownHand,
        spectatorHands: spectatorHand
          ? {
              ...state.spectatorHands,
              [seatId]: spectatorHand.filter((held) => held !== card),
            }
          : state.spectatorHands,
        currentField: event.payload.field,
        revealedAgari: null,
        currentTurnSeatId:
          event.payload.nextSeatId ?? state.currentTurnSeatId,
        revealedHands: revealedHand
          ? {
              ...state.revealedHands,
              [seatId]: revealedHand.filter((revealed) => revealed !== card),
            }
          : state.revealedHands,
      };
    }
    case 'field-updated': {
      return { ...state, currentField: event.payload };
    }
    case 'field-complete': {
      const field = event.payload.field;
      const nextSeatId = event.payload.nextSeatId;
      return {
        ...state,
        currentTurnSeatId: nextSeatId ?? state.currentTurnSeatId,
        currentField: nextSeatId
          ? createEmptyField(nextSeatId)
          : state.currentField,
        fields: dedupeCompletedFields([...state.fields, field]),
      };
    }
    case 'round-results': {
      return {
        ...state,
        teamScores: event.payload.scores,
        roundSettlement: event.payload.settlement,
      };
    }
    case 'new-round-started': {
      const currentTurnSeatId = event.payload.currentTurnSeatId;
      const negriSeatId = event.payload.negriSeatId;
      return {
        ...state,
        players: event.payload.players,
        currentTurnSeatId,
        gamePhase: event.payload.gamePhase,
        roundSettlement: null,
        currentField: event.payload.currentField,
        fields: dedupeCompletedFields(event.payload.completedFields),
        negriCard: event.payload.negriCard,
        negriSeatId,
        revealedAgari: event.payload.revealedAgari,
        revealedHands: {},
        openDeclared: false,
        openResolved: false,
        blowState: {
          ...createEmptyBlowState(),
          currentTrump: event.payload.currentTrump,
          currentHighestDeclaration: event.payload.currentHighestDeclaration
            ? event.payload.currentHighestDeclaration
            : null,
          declarations: event.payload.blowDeclarations,
        },
      };
    }
  }
};
