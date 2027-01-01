import { useModalDismissGate } from '@/hooks/useModalDismissGate';
import { chomboConfirmationKey } from '@meitra/game-client/chombo-confirmation';
import { Text } from '@/components/ui/Text';
import { ChomboReportPanel } from '@/components/game/ChomboReportPanel';
import { ChomboScenarioPanel } from '@/components/game/ChomboScenarioPanel';
import { ChomboConfirmation } from '@/components/game/ChomboConfirmation';
import { RoundSettlementPanel } from '@/components/game/RoundSettlementPanel';
import {
  type ChomboViolationType,
  type DevChomboScenarioType,
  type TrumpType,
} from '@meitra/contracts/game';
import type { DealAnimationCue } from '@meitra/game-client/deal-animation';
import { EMPTY_HAND, faceUpHandForSeat } from '@meitra/game-client/face-up-hand';
import type { CardDropAction } from '@meitra/game-client/drag-action';
import {
  withPendingFieldCard,
  withoutPendingHandCard,
} from '@meitra/game-client/pending-hand-card';
import {
  canPlaceNegriInPro,
  showsNegriGuide,
} from '@meitra/game-client/negri-placement';
import { shouldPlayCardSelectionSound } from '@meitra/game-client/sound-effects';
import type {
  GameHistoryReplayViewContract,
  GameHistorySummaryContract,
} from '@meitra/contracts/game-history';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';

import { BidMark } from '@/components/game/BidMark';
import { BlowControls } from '@/components/game/BlowControls';
import { GameHistory } from '@/components/game/GameHistory';
import { PlayerSeat } from '@/components/game/PlayerSeat';
import { SuitMarks } from '@/components/game/SuitMarks';
import { PlayerIdentity } from '@/components/game/PlayerIdentity';
import { PLAYER_SEAT_WIDTH, playerAvatarSize } from '@/theme/players';
import { StartPlayerJanken } from '@/components/game/StartPlayerJanken';
import { CompletedTrickPiles } from '@/components/game/CompletedTrickPiles';
import { FieldMat } from '@/components/game/FieldMat';
import { PlayingCard } from '@/components/game/PlayingCard';
import { HandFan } from '@/components/game/HandFan';
import { MiniCard } from '@/components/game/MiniCard';
import { NegriCard } from '@/components/game/NegriCard';
import { NegriGuide, NegriGuideCard } from '@/components/game/NegriGuide';
import { computeFieldCardWidth, useFieldMatSize } from '@/hooks/useFieldMatSize';
import { useTextScale } from '@/context/FontSizeContext';
import { useHandFanMetrics } from '@/hooks/useHandFanMetrics';
import { TrickTally } from '@/components/game/TrickTally';
import { ScoreBoard } from '@/components/game/ScoreBoard';
import { ChatPanel } from '@/components/social/ChatPanel';
import { useTutorialAnchorRefs } from '@/components/tutorial/TutorialAnchors';
import { useScreenTapDismiss, useScreenTapProtection } from '@/components/ui/ScreenTapBoundary';
import { Button } from '@/components/ui/Button';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { isCardPlayable } from '@/lib/cards';
import {
  BROKEN_HAND_REDEAL_WAIT_MS,
  canCallFourJacksAfterAgari,
} from '@meitra/game-client/broken-hand';
import { isFieldOpenForPlay } from '@meitra/game-client/card-legality';
import { confirmAction } from '@/lib/confirm-action';
import { hasPlacedNegriInMatch, rememberNegriInMatch } from '@/lib/negri-guide';
import {
  getCardSeatPosition,
  getSeatOrderWithSelfBottom,
} from '@/lib/table-order';
import { getStrengthOrderLabel } from '@/lib/trump-display';
import { trumpLabel } from '@/lib/trump-labels';
import { themedStyles } from '@/theme/themed';
import { cardHeight, fieldCardOffsets, HAND_FAN_HORIZONTAL_PADDING, MINI_CARD_DIMENSIONS } from '@/theme/cards';
import type { MobileFirstTurnReveal } from '@/context/GameContext';
import type { MobileGameSnapshot, MobilePlayer } from '@/types/game';
import { t } from '@/i18n';

interface GameHistoryData {
  replay: GameHistoryReplayViewContract | null;
  summary: GameHistorySummaryContract | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

interface GameBoardProps {
  game: MobileGameSnapshot;
  isHost: boolean;
  onDeclare: (trump: TrumpType, pairs: number) => void;
  onConfirmRoundResults?: () => void;
  onPass: () => void;
  onSelectNegri: (card: string) => void;
  onDeclareOpen?: () => void;
  onRevealBrokenHand?: () => void;
  onCardSelection?: () => void;
  onCancel?: () => void;
  onHandReorder?: () => void;
  onChomboCue?: (correct: boolean) => void;
  onChomboPresent?: () => void;
  onChomboDismiss?: () => void;
  onPlayCard: (card: string) => void;
  onReportChombo?: (violatorSeatId: string, violationType: ChomboViolationType) => void;
  /** Development builds only. */
  onSetupChomboScenario?: (violationType: DevChomboScenarioType) => void;
  onSelectBaseSuit: (suit: string) => void;
  onReplaceWithCOM: (seatId: string) => void;
  onLeave: () => void;
  /** For a host screen with its own way out, such as the tutorial. */
  hideOptionsMenu?: boolean;
  actionsDisabled?: boolean;
  history?: GameHistoryData;
  roomId?: string;
  firstTurnReveal?: MobileFirstTurnReveal | null;
  onFirstTurnRevealDone?: () => void;
  dealAnimationCue?: DealAnimationCue | null;
  /** A card this player sent to the field or to Negri, not shown until the server answers. */
  pendingHandCard?: string | null;
  /** The same card when it was played, drawn on the field until the server answers. */
  pendingFieldCard?: string | null;
}

const noChomboCue = () => undefined;

/** Room the player's seat needs in the field for a Negri with its name below. */
const SELF_NEGRI_STACKED_HEIGHT = 164;

export function GameBoard({
  game,
  isHost,
  onDeclare,
  onConfirmRoundResults = () => undefined,
  onPass,
  onSelectNegri,
  onDeclareOpen = () => undefined,
  onRevealBrokenHand = () => undefined,
  onCardSelection = () => undefined,
  onCancel = () => undefined,
  onHandReorder = () => undefined,
  onChomboCue = noChomboCue,
  onChomboPresent = noChomboCue,
  onChomboDismiss = noChomboCue,
  onPlayCard,
  onReportChombo = () => undefined,
  onSetupChomboScenario,
  onSelectBaseSuit,
  onReplaceWithCOM,
  onLeave,
  hideOptionsMenu = false,
  actionsDisabled = false,
  history,
  roomId,
  firstTurnReveal = null,
  onFirstTurnRevealDone,
  dealAnimationCue = null,
  pendingHandCard = null,
  pendingFieldCard = null,
}: GameBoardProps) {
  const styles = useStyles();
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [pendingAction, setPendingActionState] = useState<
    'card' | 'negri' | 'suit' | null
  >(null);
  const pendingActionRef = useRef<typeof pendingAction>(null);
  const setPendingAction = useCallback((action: typeof pendingAction) => {
    pendingActionRef.current = action;
    setPendingActionState(action);
  }, []);
  const [leaving, setLeaving] = useState(false);
  const [showStrength, setShowStrength] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showChombo, setShowChombo] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const chomboPending = chomboConfirmationKey(game.matchId ?? game.roomId, game.gamePhase, game.roundSettlement) !== null;
  const modalDismissGate = useModalDismissGate({ options: showOptions, chat: showChat, history: showHistory, chombo: showChombo });
  const [handDragActive, setHandDragActive] = useState(false);
  // What letting go of the held hand card would do right now.
  const [handDropPreview, setHandDropPreview] = useState<CardDropAction | null>(
    null,
  );
  // Where a pro-mode drag sets the Negri aside: the frame and the seat under it.
  const selfNegriRef = useRef<ViewInstance>(null);
  const selfSeatRef = useRef<ViewInstance>(null);
  const negriDropTargets = useMemo(() => [selfNegriRef, selfSeatRef], []);
  const fieldMatRef = useRef<ViewInstance>(null);
  const handFanRef = useRef<ViewInstance>(null);
  const anchorRef = useTutorialAnchorRefs();
  const [boardHeight, setBoardHeight] = useState(0);
  const [fieldAreaHeight, setFieldAreaHeight] = useState<number | null>(null);
  const [handAreaWidth, setHandAreaWidth] = useState(0);
  const [redealWaitExpired, setRedealWaitExpired] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [spectatorPerspectiveId, setSpectatorPerspectiveId] = useState<
    string | null
  >(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set by the open entry of the options menu; the confirmation waits for the
  // menu to close (see the effect after canDeclareOpen).
  const openConfirmPendingRef = useRef(false);

  useEffect(() => {
    if (!chomboPending) return;
    setShowOptions(false);
    setShowChat(false);
    setShowHistory(false);
    setShowChombo(false);
    openConfirmPendingRef.current = false;
  }, [chomboPending]);

  useEffect(() => {
    let cancelled = false;
    const updateReducedMotion = (enabled: boolean) => {
      if (!cancelled) setReducedMotion(enabled);
    };
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      updateReducedMotion,
    );
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(updateReducedMotion);
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  const hostSeatId =
    game.players.find((p) => p.isHost)?.seatId ??
    game.players[0]?.seatId ??
    null;
  const perspectiveSeatId = game.isSpectator
    ? spectatorPerspectiveId ?? hostSeatId
    : game.youSeatId;

  useEffect(() => {
    if (!game.isSpectator) return;
    const valid = game.players.some(
      (p) => p.seatId === spectatorPerspectiveId,
    );
    if (!valid) setSpectatorPerspectiveId(hostSeatId);
  }, [game.isSpectator, game.players, hostSeatId, spectatorPerspectiveId]);

  const self = game.players.find(
    (player) => player.seatId === perspectiveSeatId,
  );
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const avatarSize = playerAvatarSize(windowWidth, boardHeight || windowHeight);
  const preferredFieldMatSize = useFieldMatSize();
  const fieldMatSize = Math.min(preferredFieldMatSize,
    fieldAreaHeight === null ? preferredFieldMatSize : Math.max(0, Math.floor(fieldAreaHeight) - 1));
  const fieldCardWidth = computeFieldCardWidth(fieldMatSize);
  const fieldOffsets = fieldCardOffsets(fieldCardWidth);
  // Size the fan from the hand it actually renders. Spectators have no
  // `game.youSeatId`, so keying off that collapsed the count to 0 and the metrics
  // fell through to the single-card branch (max width, zero overlap).
  const selfHand =
    faceUpHandForSeat({
      seatId: perspectiveSeatId,
      viewerSeatId: game.youSeatId,
      isSpectator: game.isSpectator,
      ownHand: game.ownHand,
      spectatorHands: game.spectatorHands,
    }) ?? EMPTY_HAND;
  // A card sent to the field or to Negri leaves the fan at once; memoized
  // because HandFan rebuilds its arrangement whenever the array changes.
  const shownHand = useMemo(
    () =>
      withoutPendingHandCard(
        selfHand,
        game.isSpectator ? null : pendingHandCard,
      ),
    [selfHand, game.isSpectator, pendingHandCard],
  );
  const shownField = useMemo(
    () =>
      withPendingFieldCard(
        game.currentField,
        game.isSpectator ? null : pendingFieldCard,
        game.youSeatId,
      ),
    [game.currentField, game.isSpectator, game.youSeatId, pendingFieldCard],
  );
  // 手札には情報枠を含めず、実測した横幅から扇の内側の余白を引く。
  const fanAvailableWidth = (handAreaWidth || windowWidth - 20) - HAND_FAN_HORIZONTAL_PADDING * 2;
  const textScale = useTextScale();
  // In play, a longer bid or a name below this width would push the tally to a
  // second row, which shrinks the field.
  const bidderFits = game.gamePhase !== 'play' || windowWidth / textScale >= 240;
  const handScale = Math.min(1, (boardHeight || windowHeight) / 620);
  // One card is drawn at the largest size. Holding that height keeps the field
  // the same size as the hand runs down to nothing.
  const { cardWidth: reservedHandCardWidth } =
    useHandFanMetrics(fanAvailableWidth, 1, handScale);
  const { cardWidth: handCardWidth, cardMargin: handCardMargin } =
    useHandFanMetrics(fanAvailableWidth, shownHand.length, handScale);
  const orderedPlayers = useMemo(
    () => getSeatOrderWithSelfBottom(game.players, perspectiveSeatId),
    [game.players, perspectiveSeatId],
  );
  const leftPlayer = orderedPlayers[1] ?? null;
  const topPlayer = orderedPlayers[2] ?? null;
  const rightPlayer = orderedPlayers[3] ?? null;
  const opponentSlots = useMemo(
    () =>
      [
        { player: leftPlayer, position: 'left' as const },
        { player: topPlayer, position: 'top' as const },
        { player: rightPlayer, position: 'right' as const },
      ].filter(
        (
          slot,
        ): slot is {
          player: MobilePlayer;
          position: 'left' | 'top' | 'right';
        } =>
          slot.player != null,
      ),
    [leftPlayer, topPlayer, rightPlayer],
  );
  // The server takes reports only against the other team, and COM seats record
  // no violations (web: getChomboReportTargets).
  const chomboReportTargets = useMemo(
    () =>
      opponentSlots
        .map(({ player }) => player)
        .filter((player) => player.team !== self?.team && !player.isCOM),
    [opponentSlots, self?.team],
  );
  const teamFieldCounts = useMemo(() => {
    const counts: Record<number, number> = { 0: 0, 1: 0 };
    for (const field of game.fields) {
      counts[field.winnerTeam] = (counts[field.winnerTeam] ?? 0) + 1;
    }
    return counts;
  }, [game.fields]);
  const highest = game.blowState.currentHighestDeclaration;
  const bidder = highest && game.players.find((player) => player.seatId === highest.seatId);
  const isProMode = game.gameMode === 'pro';
  const hasFourJacksAfterAgari = canCallFourJacksAfterAgari({
    gamePhase: game.gamePhase,
    hasRequiredBroken: self?.hasRequiredBroken,
    isDeclarationWinner: highest?.seatId === game.youSeatId,
    negriCard: game.negriCard,
    completedFieldCount: game.fields.length,
    fieldCardCount: game.currentField?.cards.length ?? 0,
  });
  // Normal mode redeals this hand by itself, so there is no move to make.
  const awaitsRedeal = !isProMode && hasFourJacksAfterAgari;
  const mustSelectNegri =
    !awaitsRedeal &&
    !isProMode &&
    !game.isSpectator &&
    game.gamePhase === 'play' &&
    highest?.seatId === game.youSeatId &&
    !game.negriCard;
  const isMyTurn =
    !game.isSpectator && game.currentTurnSeatId === game.youSeatId;
  const canPlayNow =
    !awaitsRedeal && isMyTurn && isFieldOpenForPlay(game.currentField);
  const canPlaceProNegri = canPlaceNegriInPro({
    gameMode: game.gameMode,
    gamePhase: game.gamePhase,
    isOwnSeat: !game.isSpectator,
    isDeclarationWinner: highest?.seatId === game.youSeatId,
    negriCard: game.negriCard,
    completedFieldCount: game.fields.length,
  });
  // Only a player's first Negri of the match gets the guide; after that the
  // frame alone is enough.
  const showNegriGuide =
    !pendingHandCard &&
    showsNegriGuide({
      canPlaceNegri: canPlaceProNegri,
      mustRevealFourJacks: hasFourJacksAfterAgari,
      completedFieldCount: game.fields.length,
      fieldCardCount: game.currentField?.cards.length ?? 0,
    }) &&
    !hasPlacedNegriInMatch(game.matchId, game.youSeatId);
  const hasPlacedOwnNegri =
    !game.isSpectator && Boolean(game.negriCard) && game.negriSeatId === game.youSeatId;
  useEffect(() => {
    if (hasPlacedOwnNegri) rememberNegriInMatch(game.matchId, game.youSeatId);
  }, [hasPlacedOwnNegri, game.matchId, game.youSeatId]);
  const overNegriFrame = handDragActive && handDropPreview === 'negri';
  const isHandPlayPhase = game.gamePhase === 'play' && !game.isSpectator;
  // The hand renders during the blow phase too, so the drop affordance needs
  // its own phase gate or it offers plays the server refuses. The drag and the
  // screen reader actions both read this list, so they offer the same moves.
  const proDropActions: CardDropAction[] =
    isProMode && isHandPlayPhase
      ? [
          ...(canPlayNow ? (['play'] as const) : []),
          ...(canPlaceProNegri ? (['negri'] as const) : []),
        ]
      : [];
  // Offered during every pro play phase, even with nobody to report (the panel
  // then says why), so the menu entry does not come and go with the seating.
  const canReportChombo = isProMode && isHandPlayPhase;
  const setupChomboScenario =
    isProMode &&
    !game.isSpectator &&
    (game.gamePhase === 'blow' || game.gamePhase === 'play')
      ? onSetupChomboScenario
      : undefined;
  const hasChomboSheet = canReportChombo || Boolean(setupChomboScenario);
  const phaseLabel = chomboPending ? t('chomboReport.menuLabel') :
    game.gamePhase === 'deal'
      ? t('board.phaseDeal')
      : game.gamePhase === 'blow'
      ? t('board.phaseBlow')
      : game.gamePhase === 'play'
        ? t('board.phasePlay')
        : game.gamePhase === 'round-end'
          ? t('board.phaseRoundEnd')
        : t('board.phaseWaiting');
  const canDeclareOpen =
    isProMode &&
    !actionsDisabled &&
    !game.isSpectator &&
    game.gamePhase === 'play' &&
    isMyTurn &&
    !pendingHandCard &&
    !pendingAction &&
    !game.currentField?.isComplete &&
    !game.currentField?.playedBySeatIds.some((seatId) => seatId === game.youSeatId) &&
    !game.openDeclared &&
    !game.openResolved &&
    Boolean(highest) &&
    Boolean(self) &&
    selfHand.length > 0;

  // On iOS an Alert raised while a Modal is being dismissed may never show, so
  // the open confirmation waits until the options menu has closed. An open
  // reveals the hand and cannot be taken back, so it asks first.
  useEffect(() => {
    if (showOptions || !openConfirmPendingRef.current) return;
    openConfirmPendingRef.current = false;
    if (!canDeclareOpen) return;
    confirmAction({
      title: t('game.openConfirmTitle'),
      message: t('game.openConfirmMessage'),
      confirmLabel: t('game.openConfirm'),
      onConfirm: onDeclareOpen,
    });
  }, [showOptions, canDeclareOpen, onDeclareOpen]);

  const hasActedInBlow =
    Boolean(self?.isPasser) ||
    game.blowState.declarations.some(
      (declaration) => declaration.seatId === self?.seatId,
    ) ||
    game.blowState.actionHistory.some(
      (action) => action.seatId === self?.seatId,
    );
  const canRevealInBlow =
    game.gamePhase === 'blow' &&
    !hasActedInBlow &&
    Boolean(self?.hasBroken || (isProMode && self?.hasRequiredBroken));
  const ownRevealedHand = game.youSeatId
    ? game.revealedHands?.[game.youSeatId]
    : undefined;
  useEffect(() => {
    setRedealWaitExpired(false);
    if (!ownRevealedHand) return;
    const timer = setTimeout(
      () => setRedealWaitExpired(true),
      BROKEN_HAND_REDEAL_WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, [ownRevealedHand]);
  const isRedealPending =
    !game.isSpectator &&
    Boolean(ownRevealedHand) &&
    !game.openDeclared &&
    !redealWaitExpired &&
    (game.gamePhase === 'blow' || hasFourJacksAfterAgari);
  const canRevealBrokenHand =
    isMyTurn &&
    !isRedealPending &&
    (canRevealInBlow ||
      (isProMode && hasFourJacksAfterAgari));
  const currentTrump = game.blowState.currentTrump;
  const needsBaseSuit =
    !game.isSpectator &&
    game.currentField?.baseCard === 'JOKER' &&
    !game.currentField.baseSuit &&
    isMyTurn;
  const selectedPlayable = useMemo(
    () =>
      Boolean(
        selectedCard &&
          self &&
          isCardPlayable(selfHand, selectedCard, game.currentField, currentTrump),
      ),
    [currentTrump, game.currentField, selectedCard, self, selfHand],
  );
  const fieldCardsKey = game.currentField?.cards.join(',') ?? '';

  useEffect(() => {
    setSelectedCard(null);
    setPendingAction(null);
  }, [game.gamePhase, game.youSeatId, setPendingAction]);

  useEffect(() => {
    setPendingAction(null);
    setSelectedCard(null);
  }, [
    actionsDisabled,
    game.currentTurnSeatId,
    fieldCardsKey,
    game.blowState.currentHighestDeclaration?.timestamp,
    game.negriCard,
    game.gameMode,
    game.isSpectator,
    setPendingAction,
  ]);

  useEffect(() => {
    setSelectedCard((card) => card && selfHand.includes(card) && !pendingHandCard ? card : null);
  }, [selfHand, pendingHandCard]);

  // A round can end while the sheet is open; without this it would pop back
  // open the next time a report becomes possible.
  useEffect(() => {
    if (!hasChomboSheet) setShowChombo(false);
  }, [hasChomboSheet]);

  const fieldsCount = game.fields.length;
  const prevFieldsCount = useRef(fieldsCount);
  useEffect(() => {
    if (fieldsCount > prevFieldsCount.current) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    prevFieldsCount.current = fieldsCount;
  }, [fieldsCount]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const markPending = (action: 'card' | 'negri' | 'suit') => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setPendingAction(action);
    timeoutRef.current = setTimeout(() => setPendingAction(null), 1800);
  };

  const handleLeave = () => {
    if (actionsDisabled || leaving) return;
    setLeaving(true);
    onLeave();
    timeoutRef.current = setTimeout(() => setLeaving(false), 1800);
  };

  const submitHandCard = (card: string, action: CardDropAction) => {
    if (actionsDisabled || pendingActionRef.current || pendingHandCard ||
        !isHandPlayPhase || !self || !selfHand.includes(card)) return;
    if (action === 'play') {
      if (!canPlayNow || mustSelectNegri ||
          (!isProMode && !isCardPlayable(selfHand, card, game.currentField, currentTrump))) return;
    } else if (!mustSelectNegri && !canPlaceProNegri) {
      return;
    }
    markPending(action === 'negri' ? 'negri' : 'card');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (action === 'negri') onSelectNegri(card);
    else onPlayCard(card);
    setSelectedCard(null);
  };

  const confirmSelected = () => {
    if (selectedCard) submitHandCard(selectedCard, mustSelectNegri ? 'negri' : 'play');
  };

  const dismissSelection = useCallback(() => setSelectedCard(null), []);
  useScreenTapDismiss(selectedCard && !mustSelectNegri ? dismissSelection : null);
  const protectSelectionActions = useScreenTapProtection();

  const selectOrPlayCard = (card: string) => {
    if (selectedCard && selectedCard !== card && !mustSelectNegri) {
      setSelectedCard(null);
      return;
    }
    if (actionsDisabled || pendingActionRef.current || pendingHandCard ||
        !isHandPlayPhase || !canPlayNow || !self || !selfHand.includes(card) ||
        (!isProMode && !isCardPlayable(selfHand, card, game.currentField, currentTrump))) return;
    if (selectedCard === card) {
      // Negri keeps its explicit confirmation; a repeated tap only deselects it.
      if (mustSelectNegri) setSelectedCard(null);
      else submitHandCard(card, 'play');
      return;
    }
    if (shouldPlayCardSelectionSound(selectedCard, card)) onCardSelection();
    setSelectedCard(card);
  };

  const handleHandDragActiveChange = useCallback((active: boolean) => {
    setHandDragActive(active);
    if (active) setSelectedCard(null);
  }, []);

  // The declarer's Negri goes in this row, so its height is held from the start
  // of play, and while a selected card hides the row.
  const holdsSpecialCards =
    Boolean(game.revealedAgari) || (self != null && highest?.seatId === self.seatId);
  // On a short screen the name goes beside the Negri, clear of the seat above.
  const negriLabelBeside =
    isProMode && fieldAreaHeight !== null && fieldAreaHeight < SELF_NEGRI_STACKED_HEIGHT * textScale;
  // Normal mode puts the Negri by the Agari. Pro mode drags it, so it goes above
  // the player's own seat, away from the way up to the field.
  const selfNegri =
    self && game.gamePhase === 'play' && game.negriCard && highest?.seatId === self.seatId ? (
      <View style={[styles.selfSpecialCard, negriLabelBeside && styles.selfSpecialCardRow]}>
        <NegriCard canReveal card={game.negriCard} size="large" />
        <Text style={styles.selfSpecialLabel}>{t('seat.negri')}</Text>
      </View>
    ) : canPlaceProNegri || mustSelectNegri ? (
      // Normal mode places the Negri with the button; its frame shows where it goes.
      <View style={[styles.selfSpecialCard, negriLabelBeside && styles.selfSpecialCardRow]}>
        <View
          style={[styles.negriFrame, overNegriFrame && styles.negriFrameOver]}
          testID="negri-frame"
        >
          {showNegriGuide && !handDragActive ? (
            <NegriGuideCard
              handCardHeight={cardHeight(handCardWidth)}
              handRef={handFanRef}
              reducedMotion={reducedMotion}
            />
          ) : null}
        </View>
        <Text style={styles.selfSpecialLabel}>{t('seat.negri')}</Text>
      </View>
    ) : null;
  // Their names hang into the gap above the fan, so the field keeps its size.
  const selfSpecialCards = self ? (
    <View
      style={[
        styles.selfSpecialCards,
        { marginBottom: -styles.selfSpecialLabel.lineHeight * textScale },
      ]}
      testID="self-special-cards"
    >
      {isProMode ? null : selfNegri}
      {game.gamePhase === 'play' && game.revealedAgari ? (
        <View style={styles.selfSpecialCard}>
          <MiniCard card={game.revealedAgari} size="large" />
          <Text style={styles.selfSpecialLabel}>{t('seat.agariShort')}</Text>
        </View>
      ) : null}
    </View>
  ) : null;

  // The dealt hand is shown from the deal on, as on the web.
  const showsOwnHand =
    game.gamePhase === 'deal' || game.gamePhase === 'blow' || game.gamePhase === 'play';
  const selfPlayerInfo = self && showsOwnHand ? (
    <View
      collapsable={false}
      ref={anchorRef(`seat:${self.seatId}`)}
      testID="self-player-info"
      style={styles.selfCard}
    >
      <PlayerIdentity
        player={self}
        avatarSize={avatarSize}
        isTurn={game.isSpectator ? game.currentTurnSeatId === self.seatId : isMyTurn}
        marks={highest?.seatId === self.seatId ? <BidMark testID="self-bid" /> : null}
      />
    </View>
  ) : null;

  return (
    <View style={styles.container} testID="game-board" onLayout={(event) => setBoardHeight(event.nativeEvent.layout.height)}>
      <View style={styles.headerRow}>
        <ScoreBoard
          pointsToWin={game.pointsToWin}
          scores={game.teamScores}
          teamNames={game.teamNames}
        />
        {!hideOptionsMenu ? (
          <LiquidGlassSurface
            fallbackStyle={styles.optionsButtonFallback}
            interactive
            style={styles.optionsButtonSurface}
            testID="game-options-trigger-surface"
          >
            <Pressable
              hitSlop={6}
              onPress={() => { if (!chomboPending) setShowOptions(true); }}
              style={styles.optionsButton}
              testID="game-options-trigger"
            >
              <Text style={styles.optionsButtonText}>···</Text>
            </Pressable>
          </LiquidGlassSurface>
        ) : null}
      </View>

      <BoardContent fitted={game.gamePhase === 'play'} dragging={handDragActive}>
        <View style={styles.topBar}>
          <Text style={styles.phase}>{phaseLabel}</Text>
          {canRevealBrokenHand ? (
            <Button onPress={onRevealBrokenHand} style={styles.compactButton}>{t('board.revealBroken')}</Button>
          ) : null}
          {isRedealPending ? (
            <Text accessibilityLiveRegion="polite" style={styles.redealPending} testID="redeal-pending">
              {t('board.redealPending')}
            </Text>
          ) : null}
          {highest ? (
            <View
              style={[styles.bidSummary, bidderFits && game.gamePhase === 'play' && [styles.bidSummaryFill, { minWidth: 92 * textScale }]]}
              testID="bid-summary"
            >
              {bidder && bidderFits ? (
                <Text numberOfLines={1} style={styles.bidder}>{bidder.name}</Text>
              ) : null}
              <Text numberOfLines={1} style={styles.trumpBadge}>
                <SuitMarks>
                  {bidderFits
                    ? t('seat.bid', {
                        trump: trumpLabel(highest.trumpType),
                        pairs: highest.numberOfPairs,
                      })
                    : `${trumpLabel(highest.trumpType)} ${highest.numberOfPairs}`}
                </SuitMarks>
              </Text>
            </View>
          ) : null}
          {game.gamePhase === 'play' || game.gamePhase === 'round-end' ? (
            <TrickTally counts={teamFieldCounts} teamNames={game.teamNames} />
          ) : null}
        </View>

        {game.gamePhase === 'round-end' && !game.roundSettlement?.scorePending ? (
          <View collapsable={false} ref={anchorRef('settlement')} style={styles.roundEndPanel}>
            {game.roundSettlement ? (
              <RoundSettlementPanel
                settlement={game.roundSettlement}
                teamNames={game.teamNames}
              />
            ) : (
              <Text style={styles.roundEndText}>{t('board.roundResultsReady')}</Text>
            )}
            {isHost && !game.isSpectator ? (
              <Button disabled={actionsDisabled} onPress={onConfirmRoundResults} sound="forward" testID="confirm-round-results">
                {t(game.roundSettlement?.scorePending ? 'board.confirmChombo' : 'board.continueNextRound')}
              </Button>
            ) : (
              <Text style={styles.roundEndText}>{t('board.waitingForRoundHost')}</Text>
            )}
          </View>
        ) : null}

        {!isProMode && showStrength && currentTrump ? (
          <View style={styles.strengthPanel}>
            <Text style={styles.strengthOrder}>
              <SuitMarks>{getStrengthOrderLabel(currentTrump)}</SuitMarks>
            </Text>
          </View>
        ) : null}

        <View style={styles.opponentsArea}>
          {opponentSlots.map(({ player, position }) => {
            const hasNegri =
              game.gamePhase === 'play' &&
              game.negriSeatId === player.seatId;
            const blowWinnerId = highest?.seatId;
            const hasAgari =
              game.gamePhase === 'play' &&
              game.revealedAgari &&
              blowWinnerId === player.seatId;
            const seatEl = (
              <PlayerSeat
                key={player.seatId}
                avatarSize={avatarSize}
                agariCard={hasAgari ? game.revealedAgari ?? undefined : undefined}
                hasWinningBid={highest?.seatId === player.seatId}
                hasPassed={
                  game.gamePhase === 'blow' &&
                  game.blowState.actionHistory.some(
                    (action) =>
                      action.seatId === player.seatId && action.type === 'pass',
                  )
                }
                isDisconnected={game.disconnectedSeatIds.includes(
                  player.seatId,
                )}
                isIdle={game.idleSeatIds.includes(player.seatId)}
                isTurn={game.currentTurnSeatId === player.seatId}
                negriCard={hasNegri ? 'hidden' : undefined}
                onPress={
                  game.isSpectator
                    ? () => setSpectatorPerspectiveId(player.seatId)
                    : undefined
                }
                player={player}
                revealedHand={game.revealedHands?.[player.seatId]}
                dealAnimationCue={dealAnimationCue}
                reducedMotion={reducedMotion}
              />
            );
            const posStyle =
              position === 'top'
                ? styles.seatTop
                : position === 'left'
                  ? styles.seatLeft
                  : styles.seatRight;
            const isDisconnected = game.disconnectedSeatIds.includes(
              player.seatId,
            );
            const isIdle = game.idleSeatIds.includes(player.seatId);
            // Matches the web condition (PlayerHand/index.tsx): the host never
            // sees the control on their own seat.
            const showReplacePanel =
              isHost &&
              !player.isCOM &&
              player.seatId !== game.youSeatId &&
              (isDisconnected || isIdle);
            return (
              <View
                key={player.seatId}
                collapsable={false}
                ref={anchorRef(`seat:${player.seatId}`)}
                style={[styles.opponentSeatSlot, posStyle]}
                testID={`opponent-seat-${player.seatId}`}
              >
                {seatEl}
                {showReplacePanel ? (
                  <View style={styles.replacePanel}>
                    <Text style={styles.replacePanelHeader}>
                      {isDisconnected ? t('seat.disconnected') : t('seat.idle')}
                    </Text>
                    <Pressable
                      onPress={() => onReplaceWithCOM(player.seatId)}
                      style={styles.replacePanelButton}
                    >
                      <Text style={styles.replacePanelButtonText}>
                        {t('waiting.replaceWithCom')}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {game.gamePhase === 'play' ? (
          <View style={styles.field}>
            <View
              style={styles.fieldStage}
              testID="field-stage"
              onLayout={(event) => setFieldAreaHeight(event.nativeEvent.layout.height)}
            >
              {/* 座布団と親の枠を同じ大きさに揃える。 */}
              <View
                collapsable={false}
                ref={anchorRef('field')}
                style={[styles.fieldCenter, { width: fieldMatSize, height: fieldMatSize }]}
                testID="field-center"
              >
                <View collapsable={false} ref={fieldMatRef} style={StyleSheet.absoluteFill} testID="field-mat">
                  <FieldMat />
                </View>
                {shownField.cards.length ? (
                  shownField.cards.map((card, index) => {
                    const seatId = shownField.playedBySeatIds[index];
                    const seat = getCardSeatPosition(
                      seatId,
                      orderedPlayers,
                    );
                    const offset = fieldOffsets[seat];
                    return (
                      <View
                        key={`${card}-${index}`}
                        style={[
                          styles.fieldCardAbsolute,
                          {
                            transform: [
                              { translateX: offset.x },
                              { translateY: offset.y },
                            ],
                            zIndex: index + 1,
                          },
                        ]}
                      >
                        <PlayingCard card={card} size="field" width={fieldCardWidth} />
                      </View>
                    );
                  })
                ) : null}
              </View>
              {selfPlayerInfo ? (
                <View style={styles.fieldSelfInfo} testID="field-self-info">
                  {isProMode && selfNegri ? (
                    <View collapsable={false} ref={selfNegriRef} testID="self-negri">
                      {selfNegri}
                      {showNegriGuide ? <NegriGuide /> : null}
                    </View>
                  ) : null}
                  {/* collapsableでないと、Androidでドロップ先を実測できない。 */}
                  <View collapsable={false} ref={selfSeatRef}>
                    {selfPlayerInfo}
                  </View>
                </View>
              ) : null}
              {/* 場の大きさが変わらないよう、場の上に重ねて出す。 */}
              {game.currentField?.baseSuit ? (
                <View pointerEvents="none" style={styles.baseSuitBadge} testID="base-suit-badge">
                  <Text style={styles.baseSuit}>
                    <SuitMarks>
                      {t('board.baseSuit', { suit: game.currentField.baseSuit })}
                    </SuitMarks>
                  </Text>
                </View>
              ) : null}
              {needsBaseSuit ? (
                <View collapsable={false} ref={anchorRef('baseSuit')} style={styles.suitSelector} testID="base-suit-selector">
                  <Text style={styles.sectionLabel}>{t('board.selectBaseSuit')}</Text>
                  <View style={styles.suitButtons}>
                    {['♠', '♥', '♦', '♣'].map((suit) => (
                      <Button
                        key={suit}
                        disabled={actionsDisabled || Boolean(pendingAction)}
                        loading={pendingAction === 'suit'}
                        onPress={() => {
                          markPending('suit');
                          onSelectBaseSuit(suit);
                        }}
                        style={styles.suitButton}
                        variant="secondary"
                      >
                        <SuitMarks>{suit}</SuitMarks>
                      </Button>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        {game.gamePhase === 'blow' ? (
          <View collapsable={false} ref={anchorRef('blow')}>
          <BlowControls
            compact
            actionHistory={game.blowState.actionHistory}
            actionsDisabled={actionsDisabled || game.isSpectator}
            currentSeatId={game.youSeatId}
            currentTurn={game.currentTurnSeatId}
            highest={highest}
            onDeclare={onDeclare}
            onPass={onPass}
            players={game.players}
          />
          </View>
        ) : null}

      </BoardContent>
      {showsOwnHand && self ? (
        <View
          style={styles.handSection}
          testID="game-hand-dock"
        >
          <View
            style={styles.handArea}
            testID="full-width-hand"
            onLayout={(event) => setHandAreaWidth(event.nativeEvent.layout.width)}
          >
            {/* 手番で出入りする1行分の高さを空けておき、場の大きさを変えない。 */}
            <View
              style={[
                styles.handInstructionRow,
                game.gamePhase === 'play' && { minHeight: styles.instruction.lineHeight * textScale },
                game.gamePhase === 'play' && holdsSpecialCards && styles.specialCardsRow,
              ]}
              testID="hand-instruction-row"
            >
              {game.gamePhase === 'play' ? null : selfPlayerInfo}
              {game.gamePhase === 'play' && (game.isSpectator || mustSelectNegri || !isMyTurn) && !(!isProMode && selectedCard) ? (
                <Text style={styles.instruction} numberOfLines={2}>
                  {game.isSpectator
                    ? t('board.spectatingHand', { name: self.name })
                    : mustSelectNegri
                      ? t('board.chooseNegri')
                      : t('board.waitingTurn')}
                </Text>
              ) : null}
              {!isProMode && selectedCard ? null : selfSpecialCards}
            </View>
            <View collapsable={false} ref={handFanRef}>
              <HandFan
                canReorder={!game.isSpectator}
                cardMargin={handCardMargin}
                cardWidth={handCardWidth}
                reservedCardWidth={reservedHandCardWidth}
                cards={shownHand}
                dealAnimationCue={dealAnimationCue}
                // Pro mode keeps every card bright, as the web hand does: a Negri
                // can be placed off turn too. It also stays bright while a sent
                // card waits for the server; the handlers refuse a second card on
                // their own.
                isCardDisabled={(card) =>
                  isHandPlayPhase &&
                    (actionsDisabled ||
                    (!isProMode &&
                      (Boolean(pendingAction) ||
                        Boolean(pendingHandCard) ||
                        !canPlayNow ||
                        !isCardPlayable(selfHand, card, game.currentField, currentTrump))))
                }
                onReorder={onHandReorder}
                onDragActiveChange={handleHandDragActiveChange}
                dropActions={proDropActions}
                fieldDropTarget={fieldMatRef}
                negriDropTargets={canPlaceProNegri ? negriDropTargets : undefined}
                onDropPreview={setHandDropPreview}
                onDropAction={(card, action) => {
                  if (!proDropActions.includes(action)) return;
                  submitHandCard(card, action);
                }}
                onSelectCard={
                  isHandPlayPhase ? selectOrPlayCard : undefined
                }
                reducedMotion={reducedMotion}
                seatId={self.seatId}
                selectedCard={selectedCard}
              />
            </View>

            {!isProMode && game.gamePhase === 'play' && !game.isSpectator ? (
              <View style={styles.selectionActionSlot} testID="hand-action-slot">
                {selectedCard ? (
                  <View {...protectSelectionActions} style={styles.selectedActions} testID="selected-card-actions">
                    {/* キャンセルを左、確定を右に配置する。 */}
                    <Button
                      hitSlop={4}
                      disabled={actionsDisabled || Boolean(pendingAction)}
                      onPress={() => {
                        onCancel();
                        setSelectedCard(null);
                      }}
                      style={styles.actionButton}
                      variant="secondary"
                    >
                      {t('common.cancel')}
                    </Button>
                    <Button
                      hitSlop={4}
                      disabled={
                        actionsDisabled ||
                        !selectedPlayable ||
                        Boolean(pendingAction)
                      }
                      loading={pendingAction === 'card' || pendingAction === 'negri'}
                      onPress={confirmSelected}
                      style={styles.actionButton}
                    >
                      {mustSelectNegri ? t('board.setNegri') : t('board.play')}
                    </Button>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
          {game.gamePhase === 'play' ? (
            <CompletedTrickPiles
              fields={game.fields.filter((field) => field.winnerTeam === self.team)}
              reducedMotion={reducedMotion}
            />
          ) : null}
        </View>
      ) : null}

      {game.paused ? (
        <View style={styles.pausedOverlay} testID="paused-overlay">
          <Text style={styles.pausedTitle}>{t('board.pausedTitle')}</Text>
          <Text style={styles.pausedText}>{t('board.pausedText')}</Text>
          {isHost ? (
            <View style={styles.pausedReplaceSection}>
              {game.players
                .filter(
                  (p) =>
                    !p.isCOM &&
                    game.disconnectedSeatIds.includes(p.seatId),
                )
                .map((p) => (
                  <Pressable
                    key={p.seatId}
                    onPress={() => onReplaceWithCOM(p.seatId)}
                    style={styles.pausedReplaceButton}
                  >
                    <Text style={styles.pausedReplaceButtonText}>
                      {t('board.replaceNamed', { name: p.name })}
                    </Text>
                  </Pressable>
                ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <Modal
        animationType="none"
        onRequestClose={() => setShowOptions(false)}
        transparent
        visible={showOptions}
        onDismiss={() => modalDismissGate.onDismiss('options')}
      >
        <View style={styles.optionsOverlay}>
          <Pressable
            onPress={() => setShowOptions(false)}
            style={StyleSheet.absoluteFill}
          />
          <LiquidGlassSurface
            fallbackStyle={styles.optionsMenuFallback}
            style={styles.optionsMenu}
            testID="game-options-menu"
          >
            <Pressable
              onPress={() => setShowOptions(false)}
              style={styles.optionsClose}
              testID="game-options-close"
            >
              <Text style={styles.optionsCloseText}>×</Text>
            </Pressable>
            {!isProMode && currentTrump ? (
              <Button
                onPress={() => {
                  setShowStrength((v) => !v);
                  setShowOptions(false);
                }}
                variant="secondary"
              >
                {t('board.strengthOrder')}
              </Button>
            ) : null}
            {roomId ? (
              <Button
                onPress={() => {
                  setShowChat(true);
                  setShowOptions(false);
                }}
                variant="secondary"
              >
                {t('board.chat')}
              </Button>
            ) : null}
            {history ? (
              <Button
                onPress={() => {
                  history.refresh();
                  setShowHistory(true);
                  setShowOptions(false);
                }}
                variant="secondary"
              >
                {t('board.gameLog')}
              </Button>
            ) : null}
            {hasChomboSheet ? (
              <Button
                onPress={() => {
                  setShowChombo(true);
                  setShowOptions(false);
                }}
                testID="game-options-chombo"
                variant="secondary"
              >
                {t('chomboReport.menuLabel')}
              </Button>
            ) : null}
            {canDeclareOpen ? (
              <Button
                onPress={() => {
                  openConfirmPendingRef.current = true;
                  setShowOptions(false);
                }}
                testID="game-options-open"
                variant="secondary"
              >
                {t('game.openAction')}
              </Button>
            ) : null}
            <Button
              disabled={actionsDisabled || leaving}
              loading={leaving}
              onPress={() => {
                setShowOptions(false);
                handleLeave();
              }}
              variant="ghost"
              style={styles.optionsItemDanger}
            >
              {t('board.leave')}
            </Button>
          </LiquidGlassSurface>
        </View>
      </Modal>

      <ChomboConfirmation
        players={game.players}
        scope={game.matchId ?? game.roomId}
        phase={game.gamePhase}
        settlement={game.roundSettlement}
        teamNames={game.teamNames}
        canConfirm={isHost && !game.isSpectator}
        disabled={actionsDisabled}
        presentationBlocked={modalDismissGate.blocked}
        onConfirm={onConfirmRoundResults}
        onCue={onChomboCue}
        onPresent={onChomboPresent}
        onDismiss={onChomboDismiss}
      />

      {roomId ? (
        <ModalSheet
          closeLabel={t('board.close')}
          onClose={() => setShowChat(false)}
          testID="game-chat-sheet"
          avoidKeyboard
          title={t('board.chat')}
          visible={showChat}
          onDismiss={() => modalDismissGate.onDismiss('chat')}
        >
          <ChatPanel roomId={roomId} />
        </ModalSheet>
      ) : null}

      {history ? (
        <ModalSheet
          closeLabel={t('board.close')}
          contentStyle={styles.historySheetContent}
          onClose={() => setShowHistory(false)}
          testID="game-history-sheet"
          title={t('board.gameLog')}
          visible={showHistory}
          onDismiss={() => modalDismissGate.onDismiss('history')}
        >
          <GameHistory
            error={history.error}
            loading={history.loading}
            onRefresh={history.refresh}
            players={game.players}
            replay={history.replay}
            summary={history.summary}
            teamNames={game.teamNames}
          />
        </ModalSheet>
      ) : null}

      <ModalSheet
        closeLabel={t('board.close')}
        onClose={() => setShowChombo(false)}
        testID="game-chombo-sheet"
        title={t('chomboReport.menuLabel')}
        visible={showChombo && hasChomboSheet}
        onDismiss={() => modalDismissGate.onDismiss('chombo')}
      >
        <ScrollView contentContainerStyle={styles.chomboSheetContent}>
          {canReportChombo ? (
            <ChomboReportPanel
              onReport={onReportChombo}
              onReported={() => setShowChombo(false)}
              players={chomboReportTargets}
            />
          ) : null}
          {setupChomboScenario ? (
            <ChomboScenarioPanel
              onSelect={(violationType) => {
                setShowChombo(false);
                setupChomboScenario(violationType);
              }}
            />
          ) : null}
        </ScrollView>
      </ModalSheet>

      {firstTurnReveal ? (
        <StartPlayerJanken
          onDone={onFirstTurnRevealDone ?? noop}
          players={game.players}
          reveal={firstTurnReveal}
        />
      ) : null}
    </View>
  );
}

const noop = () => {};

function BoardContent({ children, fitted, dragging }: PropsWithChildren<{ fitted: boolean; dragging: boolean }>) {
  const styles = useStyles();
  if (fitted) {
    return <View style={styles.playContent} testID="game-board-content">{children}</View>;
  }
  return (
    <ScrollView contentContainerStyle={styles.scrollContent} scrollEnabled={!dragging}
      showsVerticalScrollIndicator={false} testID="game-board-scroll">
      {children}
    </ScrollView>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerRow: {
    // Keeps the full team names, which open below the score, above the board.
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundElevated,
    minHeight: 32,
  },
  playContent: {
    flex: 1,
    minHeight: 0,
    gap: 4,
    padding: 6,
    paddingBottom: 0,
  },
  scrollContent: {
    gap: 10,
    padding: 10,
    paddingBottom: 40,
  },
  topBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  phase: {
    color: colors.goldText,
    fontSize: 12,
    fontWeight: '800',
  },
  redealPending: {
    flexShrink: 1,
    color: colors.goldText,
    fontSize: 12,
    fontWeight: '700',
  },
  trumpBadge: {
    flexShrink: 0,
    color: colors.goldText,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.panelStrong,
    overflow: 'hidden',
  },
  bidSummary: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  // Only takes the width left in the row. A long name is cut rather than
  // pushing the trick counts to a second line, which would shrink the field.
  // The minimum width set in place holds the bid alone, so that it never runs
  // into the trick counts.
  bidSummaryFill: { flex: 1 },
  bidder: {
    flexShrink: 1,
    minWidth: 0,
    color: colors.goldText,
    fontSize: 12,
    fontWeight: '800',
  },
  optionsButtonSurface: {
    width: 40,
    alignSelf: 'stretch',
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  optionsButtonFallback: {
    backgroundColor: colors.backgroundElevated,
  },
  optionsButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsButtonText: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 2,
  },
  optionsOverlay: {
    flex: 1,
    alignItems: 'flex-end',
    paddingTop: 60,
    paddingRight: 10,
    backgroundColor: colors.modalOverlay,
  },
  optionsMenu: {
    position: 'relative',
    zIndex: 1,
    width: 200,
    gap: 8,
    padding: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionsMenuFallback: {
    backgroundColor: colors.panel,
  },
  optionsClose: {
    alignSelf: 'flex-end',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionsCloseText: {
    color: colors.textMuted,
    fontSize: 16,
    fontWeight: '700',
  },
  optionsItemDanger: {
    borderColor: colors.danger,
  },
  strengthPanel: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.panelStrong,
  },
  strengthOrder: {
    color: colors.text,
    fontSize: 12,
    lineHeight: 18,
  },
  opponentsArea: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 4,
  },
  opponentSeatSlot: {
    flex: 1,
    minWidth: 0,
    maxWidth: PLAYER_SEAT_WIDTH,
  },
  seatLeft: {
    marginTop: 4,
  },
  seatTop: {
    marginTop: 0,
  },
  seatRight: {
    marginTop: 4,
  },
  replacePanel: {
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.panelStrong,
  },
  replacePanelHeader: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '800',
  },
  replacePanelButton: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: colors.danger,
  },
  replacePanelButtonText: {
    color: colors.onDanger,
    fontSize: 11,
    fontWeight: '800',
  },
  field: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 0,
  },
  sectionLabel: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  fieldStage: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldSelfInfo: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    alignItems: 'flex-start',
    gap: 2,
  },
  fieldCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldCardAbsolute: {
    position: 'absolute',
    alignItems: 'center',
  },
  // Opposite the player's own seat info, over a corner the cards leave free.
  baseSuitBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelStrong,
  },
  baseSuit: {
    color: colors.goldText,
    fontSize: 13,
    textAlign: 'center',
  },
  // At the top, so the Joker just played at the bottom stays in view.
  suitSelector: {
    position: 'absolute',
    top: 4,
    alignSelf: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelStrong,
  },
  suitButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  suitButton: {
    flex: 1,
    // The row is as wide as the label above it, which is short in Japanese.
    minWidth: 56,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  handSection: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 4,
    backgroundColor: colors.background,
  },
  handInstructionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 28,
  },
  specialCardsRow: {
    minHeight: MINI_CARD_DIMENSIONS.large.height,
  },
  selfSpecialCards: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selfCard: {
    width: PLAYER_SEAT_WIDTH,
    alignSelf: 'flex-start',
  },
  selfSpecialCard: {
    alignItems: 'center',
  },
  selfSpecialCardRow: {
    flexDirection: 'row',
    gap: 4,
  },
  selfSpecialLabel: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  handArea: {
    width: '100%',
    minWidth: 0,
    gap: 4,
  },
  instruction: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 14,
  },
  negriFrame: {
    ...MINI_CARD_DIMENSIONS.large,
    borderRadius: 4,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.gold,
  },
  negriFrameOver: {
    borderStyle: 'solid',
    backgroundColor: colors.goldSubtle,
  },
  selectedActions: {
    flexDirection: 'row',
    gap: 10,
  },
  selectionActionSlot: {
    minHeight: 44,
  },
  actionButton: {
    flex: 1,
    minHeight: 44,
  },
  compactButton: {
    minHeight: 32,
    paddingHorizontal: 8,
  },
  roundEndPanel: {
    alignItems: 'center',
    gap: 12,
    padding: 20,
    borderRadius: 12,
    backgroundColor: colors.panel,
  },
  roundEndText: {
    color: colors.text,
    fontSize: 16,
    textAlign: 'center',
  },
  pausedOverlay: {
    ...StyleSheet.absoluteFill,
    // Above headerRow, so a paused game covers the score and the menu too.
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 30,
    backgroundColor: colors.overlay,
  },
  pausedTitle: {
    color: colors.onScrim,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  pausedText: {
    color: colors.onScrimMuted,
    fontSize: 16,
    textAlign: 'center',
  },
  pausedReplaceSection: {
    gap: 10,
    marginTop: 16,
    width: '80%',
    maxWidth: 300,
  },
  pausedReplaceButton: {
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: colors.danger,
  },
  pausedReplaceButtonText: {
    color: colors.onDanger,
    fontSize: 15,
    fontWeight: '800',
  },
  historySheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  chomboSheetContent: {
    gap: 16,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
}));
