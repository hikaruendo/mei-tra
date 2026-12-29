import { useHandSortDirection } from '@/contexts/HandSortContext';
import React, { useState, useEffect, useRef } from 'react';
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { useLocale, useTranslations } from 'next-intl';
import { Player, GamePhase, GameActions, CompletedField, Field, TrumpType, BlowDeclaration, TeamNames } from '@/types/game.types';
import { CardFace } from '@/components/game/CardFace';
import { ProDraggableCard } from './ProDraggableCard';
import { NegriGuideCard } from './NegriGuideCard';
import { hasPlacedNegriInMatch, rememberNegriInMatch } from '@/lib/negri-guide';
import { CompletedFields, TakenCardPreview } from '@/components/game/CompletedFields';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { NegriCard } from '@/components/game/NegriCard';
import styles from './index.module.scss';
import { PlayAndCancelBtn } from '@/components/game/PlayAndCancelBtn';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import {
  DEAL_CARD_DURATION_MS,
  DEAL_CARD_INITIAL_SCALE,
  DEAL_CARD_STAGGER_MS,
  DEAL_CARD_TRANSLATE_X,
  dealAnimationRemainingMs,
  type DealAnimationCue,
} from '@meitra/game-client/deal-animation';
import { shouldPlayCardSelectionSound } from '@meitra/game-client/sound-effects';
import {
  classifyCardDrop,
  isPointInRect,
  negriDropRect,
  type CardDropAction,
} from '@meitra/game-client/drag-action';
import {
  canPlaceNegriInPro,
  showsNegriGuide,
} from '@meitra/game-client/negri-placement';
import {
  BROKEN_HAND_REDEAL_WAIT_MS,
  canCallFourJacksAfterAgari,
} from '@meitra/game-client/broken-hand';
import { isFieldOpenForPlay } from '@meitra/game-client/card-legality';
import { withoutPendingHandCard } from '@meitra/game-client/pending-hand-card';
import { useCardValidation } from './hooks/useCardValidation';
import {
  orientDealtHand,
  reorderHand,
  syncHandOrder,
  type HandDropSide,
} from '@meitra/game-client/hand-order';
import type { GameMode } from '@contracts/room';
import { EMPTY_HAND } from '@meitra/game-client/face-up-hand';

const HAND_CARD_METRICS = {
  width: 80,
  overlap: '-15px',
  hoverLift: 28,
  hoverOverlap: '-0.6rem',
  spreadLift: 18,
  minHeight: 160,
};

type DropPlacement = {
  card: string;
  side: HandDropSide;
};

interface PlayerHandProps {
  player: Player;
  isCurrentTurn: boolean;
  negriCard: string | null;
  negriSeatId?: string | null;
  gamePhase: GamePhase | null;
  whoseTurn: string | null;
  gameActions: GameActions;
  position: string;
  agariCard?: string;
  currentHighestDeclaration?: Pick<BlowDeclaration, 'seatId'> & Partial<Pick<BlowDeclaration, 'trumpType' | 'numberOfPairs'>>;
  hasActedInBlow?: boolean;
  revealedHand?: string[];
  openDeclared?: boolean;
  /** 表向きに出す手札。自分の席か、観戦者が選んだ席にだけ渡る。 */
  faceUpHand?: string[];
  completedFields: CompletedField[];
  /** Fields completed this round by either team, unlike the team-filtered completedFields. */
  completedFieldCount?: number;
  currentSeatId: string;
  /** Null outside a real match, as in the tutorial. */
  currentMatchId?: string | null;
  currentField: Field | null;
  currentTrump: TrumpType | null;
  gameMode: GameMode;
  isHost?: boolean;
  isIdle?: boolean;
  isDisconnected?: boolean;
  isSpectator?: boolean;
  isSpectatorPerspective?: boolean;
  onSpectatorPerspectiveChange?: (seatId: string) => void;
  onReplaceWithCOM?: (seatId: string) => void;
  takenCount?: number;
  teamNames?: TeamNames;
  dealAnimationCue?: DealAnimationCue | null;
  onCardSelection?: () => void;
  onCancel?: () => void;
  onHandReorder?: () => void;
  /** A card this player sent to the field or to Negri, not shown until the server answers. */
  pendingHandCard?: string | null;
}

export const PlayerHand: React.FC<PlayerHandProps> = ({
  player,
  isCurrentTurn,
  negriCard,
  negriSeatId = null,
  gamePhase,
  whoseTurn,
  gameActions,
  position,
  agariCard,
  currentHighestDeclaration,
  hasActedInBlow = false,
  revealedHand,
  openDeclared = false,
  faceUpHand: hand = EMPTY_HAND,
  completedFields,
  completedFieldCount = 0,
  currentSeatId,
  currentMatchId = null,
  currentField,
  currentTrump,
  gameMode = 'normal',
  isHost = false,
  isIdle = false,
  isDisconnected = false,
  isSpectator = false,
  isSpectatorPerspective = false,
  onSpectatorPerspectiveChange,
  onReplaceWithCOM,
  takenCount = 0,
  teamNames,
  dealAnimationCue = null,
  onCardSelection = () => {},
  onCancel = () => {},
  onHandReorder = () => {},
  pendingHandCard = null,
}) => {
  const t = useTranslations('playerHand');
  const tGameInfo = useTranslations('gameInfo');
  const tStatus = useTranslations('playerStatus');
  const tBlow = useTranslations('blowControls');
  const locale = useLocale();
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const selectedCardElementRef = useRef<HTMLDivElement>(null);
  const selectedActionsRef = useRef<HTMLDivElement>(null);
  const [selectedNegriCard, setSelectedNegriCard] = useState<string | null>(null);
  const handSortDirection = useHandSortDirection();
  const [displayHand, setDisplayHand] = useState(() => orientDealtHand(hand, handSortDirection));
  const displayHandRef = useRef(displayHand);
  const handViewRef = useRef({ direction: handSortDirection, seatId: player.seatId });
  // The hand as the server last sent it, so the sync effect can tell an
  // arrangement change from the hand itself changing.
  const syncedHandRef = useRef(hand);
  const [draggingCard, setDraggingCard] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [activeDragCard, setActiveDragCard] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null);
  // Chromium cancels the pointer stream (pointercancel) when a native HTML5
  // drag takes over. That cancel must not wipe the drag state the native drag
  // is still using, or the drop marker dies a few frames into every drag.
  const nativeDragRef = useRef(false);
  const suppressClickRef = useRef(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const pointerDragFinishedRef = useRef(false);
  // What releasing the held pro-mode card would do right now.
  const [dropAction, setDropAction] = useState<CardDropAction | null>(null);
  // The empty Negri frame, where a card is let go to become the Negri.
  const negriTargetRef = useRef<HTMLDivElement>(null);
  const [dealAnimationElapsedMs, setDealAnimationElapsedMs] = useState<
    number | null
  >(null);
  const autoRevealAttemptedRef = useRef(false);
  const [redealWaitExpired, setRedealWaitExpired] = useState(false);
  const handCardMetrics = HAND_CARD_METRICS;
  const { isValidCardPlay } = useCardValidation(hand, currentField, currentTrump);
  // Pro mode deliberately lets an illegal card go out; the server records it as
  // a chombo candidate.
  const isCardPlayable = (card: string) =>
    gameMode === 'pro' || isValidCardPlay(card).isValid;

  const isCurrentPlayer = currentSeatId === player.seatId;
  const canActAsCurrentPlayer = isCurrentPlayer && !isSpectator;
  const isWinningPlayer = currentHighestDeclaration?.seatId === player.seatId;
  const hasFourJacksAfterAgari = canCallFourJacksAfterAgari({
    gamePhase,
    hasRequiredBroken: player.hasRequiredBroken,
    isDeclarationWinner: isWinningPlayer,
    negriCard,
    completedFieldCount,
    fieldCardCount: currentField?.cards.length ?? 0,
  });
  // Normal mode redeals this hand by itself, so there is no move to make.
  const awaitsRedeal = gameMode === 'normal' && hasFourJacksAfterAgari;
  const canPlayNow =
    !awaitsRedeal && whoseTurn === currentSeatId && isFieldOpenForPlay(currentField);
  const playerDeclaration = isWinningPlayer && currentHighestDeclaration?.trumpType
    ? {
      trumpType: currentHighestDeclaration.trumpType,
      numberOfPairs: currentHighestDeclaration.numberOfPairs,
    }
    : null;
  const shouldSelectNegri =
    gameMode === 'normal' && gamePhase === 'play' && canActAsCurrentPlayer && isWinningPlayer && !negriCard &&
    !awaitsRedeal;
  const canPlaceProNegri = canPlaceNegriInPro({
    gameMode,
    gamePhase,
    isOwnSeat: canActAsCurrentPlayer,
    isDeclarationWinner: isWinningPlayer,
    negriCard,
    completedFieldCount,
  });
  // Only a player's first Negri of the match gets the guide; after that the
  // frame alone is enough.
  const showNegriGuide =
    !pendingHandCard &&
    (shouldSelectNegri || showsNegriGuide({
      canPlaceNegri: canPlaceProNegri,
      mustRevealFourJacks: hasFourJacksAfterAgari,
      completedFieldCount,
      fieldCardCount: currentField?.cards.length ?? 0,
    })) &&
    !hasPlacedNegriInMatch(currentMatchId, player.seatId);
  const canRevealInBlow =
    gamePhase === 'blow' && !hasActedInBlow &&
    (player.hasBroken || (gameMode === 'pro' && player.hasRequiredBroken));
  const isRedealPending =
    canActAsCurrentPlayer &&
    Boolean(revealedHand) &&
    !openDeclared &&
    !redealWaitExpired &&
    (gamePhase === 'blow' || hasFourJacksAfterAgari);
  const canRevealBrokenHand = canActAsCurrentPlayer && !isRedealPending && (
    canRevealInBlow ||
    (gameMode === 'pro' && hasFourJacksAfterAgari)
  );
  const showAgariPanel = Boolean(isCurrentPlayer && agariCard && isWinningPlayer);
  const showOwnAgari = position === 'bottom' && showAgariPanel;
  const ownNegriCard = negriCard && negriSeatId === player.seatId ? negriCard : null;
  // The bottom seat keeps its Negri and Agari at the top right of the hand, as
  // the mobile app does (GameBoard selfSpecialCards).
  const showOwnNegri = position === 'bottom' && ownNegriCard !== null;
  const showNegriFrame = position === 'bottom' && (shouldSelectNegri || canPlaceProNegri);
  const hasPlacedOwnNegri = canActAsCurrentPlayer && ownNegriCard !== null;
  const replaceWithComStatusLabel = isDisconnected
    ? tStatus('disconnected')
    : tStatus('idle');
  const takenCountLabel = t.has('takenCount')
    ? t('takenCount', { count: takenCount })
    : locale === 'ja'
      ? `${takenCount}組`
      : `${takenCount} sets`;
  const teamLabel = getTeamDisplayName(player.team, teamNames, (team) =>
    tGameInfo(team === 0 ? 'teamRed' : 'teamBlack'),
  );

  useEffect(() => {
    if (hasPlacedOwnNegri) rememberNegriInMatch(currentMatchId, player.seatId);
  }, [hasPlacedOwnNegri, currentMatchId, player.seatId]);

  useEffect(() => {
    setRedealWaitExpired(false);
    if (!revealedHand) return;
    const timer = setTimeout(
      () => setRedealWaitExpired(true),
      BROKEN_HAND_REDEAL_WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, [revealedHand]);

  const fieldCardsKey = currentField?.cards.join(',') ?? '';

  useEffect(() => {
    setSelectedCard(null);
    setSelectedNegriCard(null);
  }, [gamePhase, gameMode, whoseTurn, currentSeatId, player.seatId, isSpectator, negriCard, fieldCardsKey]);

  useEffect(() => {
    setSelectedCard((card) => card && hand.includes(card) && !pendingHandCard ? card : null);
    setSelectedNegriCard((card) => card && hand.includes(card) && !pendingHandCard ? card : null);
  }, [hand, pendingHandCard]);

  useEffect(() => {
    if (!selectedCard) return;
    let active = true;
    const dismissOutsideSelection = (event: MouseEvent) => {
      if (!(event.target instanceof Node) ||
          selectedCardElementRef.current?.contains(event.target) ||
          selectedActionsRef.current?.contains(event.target)) return;
      // Capture catches controls that stop bubbling. Defer until their own
      // action runs, so cancelling never steals a button click or selects a
      // different card in the same interaction.
      setTimeout(() => { if (active) setSelectedCard(null); }, 0);
    };
    document.addEventListener('click', dismissOutsideSelection, true);
    return () => {
      active = false;
      document.removeEventListener('click', dismissOutsideSelection, true);
    };
  }, [selectedCard]);

  const beginHandDrag = () => {
    suppressClickRef.current = true;
    setSelectedCard(null);
    setSelectedNegriCard(null);
  };

  // Buttons, taps and drops share the same phase/turn checks and send path.
  const submitHandCard = (card: string, action: CardDropAction) => {
    if (!canActAsCurrentPlayer || gamePhase !== 'play' || pendingHandCard ||
        !hand.includes(card)) return;
    if (action === 'play') {
      if (!canPlayNow || shouldSelectNegri || !isCardPlayable(card)) return;
      gameActions.playCard(card);
    } else {
      if (!canPlaceProNegri && !(shouldSelectNegri && canPlayNow && isCardPlayable(card))) return;
      gameActions.selectNegri(card);
    }
    setSelectedCard(null);
    setSelectedNegriCard(null);
  };

  useEffect(() => {
    // Pro mode lets the player keep four jacks, so it only reveals on request.
    // The declaration winner's fourth jack came from the agari, just before the
    // play phase arrives, and the server reveals that hand by itself.
    if (
      gamePhase !== 'blow' ||
      isWinningPlayer ||
      gameMode === 'pro' ||
      !canActAsCurrentPlayer ||
      !player.hasRequiredBroken
    ) {
      autoRevealAttemptedRef.current = false;
      return;
    }

    if (autoRevealAttemptedRef.current) {
      return;
    }

    autoRevealAttemptedRef.current = true;
    gameActions.revealBrokenHand(player.seatId);
  }, [
    gamePhase,
    gameMode,
    gameActions,
    canActAsCurrentPlayer,
    isWinningPlayer,
    player.hasRequiredBroken,
    player.seatId,
  ]);

  useEffect(() => {
    const previousHand = syncedHandRef.current;
    syncedHandRef.current = hand;

    const viewChanged = handViewRef.current.direction !== handSortDirection ||
      handViewRef.current.seatId !== player.seatId;
    handViewRef.current = { direction: handSortDirection, seatId: player.seatId };
    const nextHand = syncHandOrder(viewChanged ? [] : displayHandRef.current, hand, handSortDirection);
    displayHandRef.current = nextHand;
    setDisplayHand(nextHand);

    // A broken hand or an all-pass round deals every hand again, and the blow
    // phase allows reordering, so that can land mid-drag. Carrying the drag
    // over would move a card the player never picked up, and when the held
    // card is not dealt back its element unmounts, so no release arrives to
    // end it. Kept in step with mei-tra-mobile HandFan.tsx.
    const handChanged =
      hand.length !== previousHand.length ||
      hand.some((card) => !previousHand.includes(card));
    if (handChanged || viewChanged) {
      nativeDragRef.current = false;
      setDraggingCard(null);
      setDragOffset({ x: 0, y: 0 });
      setDropPlacement(null);
      setDropAction(null);
      // dnd-kit keeps its pro-mode drag alive; handleDndEnd ignores a drag
      // whose card is no longer the one recorded here.
      setActiveDragCard(null);
    }
  }, [hand, player.seatId, handSortDirection]);

  useEffect(() => {
    if (
      !dealAnimationCue ||
      !dealAnimationCue.seatIds.includes(player.seatId) ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDealAnimationElapsedMs(null);
      return;
    }

    const now = Date.now();
    const remainingMs = dealAnimationRemainingMs(
      dealAnimationCue,
      (hand.length || player.handCount),
      now,
    );
    if (remainingMs <= 0) {
      setDealAnimationElapsedMs(null);
      return;
    }

    setDealAnimationElapsedMs(Math.max(0, now - dealAnimationCue.startedAt));
    const timeout = setTimeout(() => setDealAnimationElapsedMs(null), remainingMs);
    return () => clearTimeout(timeout);
  }, [dealAnimationCue, hand.length, player.handCount, player.seatId]);

  const reorderDisplayHand = (
    sourceCard: string,
    targetCard: string,
    side: DropPlacement['side'],
  ) => {
    const nextHand = reorderHand(
      displayHandRef.current,
      sourceCard,
      targetCard,
      side,
    );
    if (!nextHand) {
      return;
    }

    displayHandRef.current = nextHand;
    setDisplayHand(nextHand);
    onHandReorder();
  };

  const getDropSide = (event: React.PointerEvent<HTMLDivElement> | React.DragEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientX < bounds.left + bounds.width / 2 ? 'before' : 'after';
  };

  const updateDropPlacement = (
    card: string,
    event: React.PointerEvent<HTMLDivElement> | React.DragEvent<HTMLDivElement>,
  ) => {
    if (!draggingCard || draggingCard === card) {
      return;
    }

    setDropPlacement({ card, side: getDropSide(event) });
  };

  // Hit-tests the hand card under the pointer. Both the normal-mode pointer
  // drag and the pro-mode dnd-kit drag read their drop point from here.
  const findDropPlacement = (
    draggedCard: string,
    clientX: number,
    clientY: number,
    fallbackTarget: EventTarget | null = null,
  ): DropPlacement | null => {
    const elementAtPointer =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(clientX, clientY)
        : fallbackTarget instanceof Element
          ? fallbackTarget
          : null;
    const targetElement = elementAtPointer?.closest<HTMLElement>('[data-hand-card]');
    const targetCard = targetElement?.dataset.handCard;

    if (!targetElement || !targetCard || targetCard === draggedCard) {
      return null;
    }

    const bounds = targetElement.getBoundingClientRect();
    return {
      card: targetCard,
      side: clientX < bounds.left + bounds.width / 2 ? 'before' : 'after',
    };
  };

  // Both modes take the Negri over the same frame.
  const isOverNegriFrame = (point: { x: number; y: number }) => {
    const frame = negriTargetRef.current?.getBoundingClientRect();
    return frame !== undefined && isPointInRect(point, negriDropRect(frame));
  };

  // A chosen card is lifted towards the frame, so a tap on it can end there.
  const isDraggedOverNegri = (event: React.PointerEvent<HTMLDivElement>) =>
    suppressClickRef.current && isOverNegriFrame({ x: event.clientX, y: event.clientY });

  const updatePointerDropPlacement = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingCard) {
      return;
    }

    const overNegri = isDraggedOverNegri(event);
    setDropAction(overNegri ? 'negri' : null);
    setDropPlacement(
      overNegri
        ? null
        : findDropPlacement(draggingCard, event.clientX, event.clientY, event.target),
    );
  };

  const finishPointerDrag = (event?: React.PointerEvent<HTMLDivElement>) => {
    if (pointerDragFinishedRef.current) {
      return;
    }
    pointerDragFinishedRef.current = true;

    if (event && event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (draggingCard && event && isDraggedOverNegri(event)) {
      submitHandCard(draggingCard, 'negri');
    } else if (draggingCard && dropPlacement) {
      reorderDisplayHand(draggingCard, dropPlacement.card, dropPlacement.side);
    }

    dragStartYRef.current = null;
    dragStartXRef.current = null;
    setDropAction(null);
    setDraggingCard(null);
    setDragOffset({ x: 0, y: 0 });
    setDropPlacement(null);
  };

  const handleCardClick = (card: string) => {
    if (suppressClickRef.current) return;
    if (!canActAsCurrentPlayer || pendingHandCard) {
      return;
    }

    if (selectedCard && selectedCard !== card) {
      setSelectedCard(null);
      return;
    }

    if (gamePhase === 'play' && canPlayNow && isCardPlayable(card)) {
      if (shouldSelectNegri) {
        if (shouldPlayCardSelectionSound(selectedNegriCard, card)) {
          onCardSelection();
        }
        setSelectedNegriCard(card);
      } else if (selectedCard === card) {
        submitHandCard(card, 'play');
      } else {
        if (shouldPlayCardSelectionSound(selectedCard, card)) {
          onCardSelection();
        }
        setSelectedCard(card);
      }
    }
  };

  // dnd-kit reports how far the pointer moved since it went down, not where it
  // is now.
  const dndPointer = ({ activatorEvent, delta }: DragMoveEvent | DragEndEvent) =>
    activatorEvent instanceof MouseEvent
      ? { x: activatorEvent.clientX + delta.x, y: activatorEvent.clientY + delta.y }
      : null;

  // The card of a pro-mode drag that is still live. A re-deal mid-drag clears
  // activeDragCard, and the drag must then neither act nor reorder.
  const heldDndCard = (event: DragMoveEvent | DragEndEvent) => {
    const card = String(event.active.data.current?.card ?? '');
    return card && card === activeDragCard ? card : null;
  };

  // What releasing here does in pro mode: place the Negri over its frame, play
  // the card when lifted high enough, or nothing (then it reorders).
  // The marker while dragging and the release both read this, so the marker
  // never shows a reorder that the release turns into a play or a Negri.
  const proDropAction = (event: DragMoveEvent | DragEndEvent): CardDropAction | null => {
    if (gameMode !== 'pro' || !canActAsCurrentPlayer || gamePhase !== 'play') {
      return null;
    }
    const pointer = dndPointer(event);
    const action = classifyCardDrop({
      deltaY: event.delta.y,
      overNegriTarget:
        canPlaceProNegri &&
        pointer !== null &&
        isOverNegriFrame(pointer),
    });
    if (action === 'negri') return 'negri';
    if (action === 'play' && canPlayNow) return 'play';
    return null;
  };

  const dndDropPlacement = (card: string, event: DragMoveEvent | DragEndEvent) => {
    const pointer = dndPointer(event);
    return pointer ? findDropPlacement(card, pointer.x, pointer.y) : null;
  };

  const handleDndMove = (event: DragMoveEvent) => {
    if (gameMode !== 'pro') return;
    const card = heldDndCard(event);
    const action = card ? proDropAction(event) : null;
    setDropAction(action);
    setDropPlacement(card && !action ? dndDropPlacement(card, event) : null);
  };

  const handleDndEnd = (event: DragEndEvent) => {
    const card = heldDndCard(event);
    const action = card ? proDropAction(event) : null;
    if (card && action === 'negri') {
      submitHandCard(card, 'negri');
    } else if (card && action === 'play') {
      submitHandCard(card, 'play');
    } else if (card) {
      // The placement is read from the release point because the release can
      // arrive before the last move has re-rendered.
      const placement = dndDropPlacement(card, event);
      if (placement) {
        reorderDisplayHand(card, placement.card, placement.side);
      }
    }
    setDropAction(null);
    setDropPlacement(null);
    setActiveDragCard(null);
  };

  // Hiding the sent card here, instead of waiting for the server's hand, keeps
  // a dropped card from landing back in its slot for the round trip.
  const shownHand = withoutPendingHandCard(displayHand, pendingHandCard);

  const renderPlayerHand = (isCurrentPlayer: boolean) => {
    if (isCurrentPlayer) {
      return (
        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => {
            beginHandDrag();
            setActiveDragCard(String(active.data.current?.card ?? ''));
          }}
          onDragMove={handleDndMove}
          onDragCancel={() => {
            setDropAction(null);
            setDropPlacement(null);
            setActiveDragCard(null);
          }}
          onDragEnd={handleDndEnd}
        >
        <div
          className={`${styles.handContainer} ${activeDragCard ? styles.holdingCard : ''} ${showNegriFrame ? styles.placingNegri : ''}`}
          onPointerMove={(event) => {
            if (canActAsCurrentPlayer && gameMode !== 'pro') {
              const deltaY = dragStartYRef.current === null ? 0 : event.clientY - dragStartYRef.current;
              const deltaX = dragStartXRef.current === null ? 0 : event.clientX - dragStartXRef.current;
              if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 6) beginHandDrag();
              setDragOffset({ x: deltaX, y: deltaY });
              updatePointerDropPlacement(event);
            }
          }}
          onPointerUp={gameMode === 'pro' ? undefined : finishPointerDrag}
          onPointerCancel={() => {
            if (nativeDragRef.current || gameMode === 'pro') {
              return;
            }
            dragStartYRef.current = null;
            dragStartXRef.current = null;
            setDropAction(null);
            setDraggingCard(null);
            setDragOffset({ x: 0, y: 0 });
            setDropPlacement(null);
          }}
          style={{
            '--player-hand-card-base-width': `${handCardMetrics.width}px`,
            '--player-hand-card-base-overlap': handCardMetrics.overlap,
            '--player-hand-card-base-hover-lift': `${handCardMetrics.hoverLift}px`,
            '--player-hand-card-base-hover-overlap': handCardMetrics.hoverOverlap,
            '--player-hand-card-container-min-height': `${handCardMetrics.minHeight}px`,
          } as React.CSSProperties}
        >
          {shownHand.map((card, index) => {
            const isSelected = card === selectedCard || card === selectedNegriCard;
            const distanceFromCenter = index - (shownHand.length - 1) / 2;
            const maxDistance = Math.max((shownHand.length - 1) / 2, 1);
            const normalizedDistance = distanceFromCenter / maxDistance;
            const cardRotation = normalizedDistance * 15;
            const cardLift = Math.pow(Math.abs(normalizedDistance), 2) * handCardMetrics.spreadLift;

            return (
              <ProDraggableCard key={card} card={card} enabled={gameMode === 'pro' && canActAsCurrentPlayer}>
              <div
                key={index}
                className={`${styles.card} ${dealAnimationElapsedMs !== null ? styles.dealingCard : ''} ${isSelected ? styles.selected : ''} ${isCardPlayable(card) ? styles.playable : styles.unplayable} ${isSpectator ? styles.spectatorCard : ''} ${gameMode !== 'pro' && draggingCard === card ? styles.dragging : ''} ${dropPlacement?.card === card && dropPlacement.side === 'before' ? styles.insertBefore : ''} ${dropPlacement?.card === card && dropPlacement.side === 'after' ? styles.insertAfter : ''}`}
                draggable={canActAsCurrentPlayer && gameMode !== 'pro'}
                onClick={() => {
                  if (
                    canActAsCurrentPlayer &&
                    gamePhase === 'play' &&
                    whoseTurn === currentSeatId
                  ) {
                    handleCardClick(card);
                  }
                }}
                onPointerDown={(event) => {
                  suppressClickRef.current = false;
                  if (canActAsCurrentPlayer && gameMode !== 'pro') {
                    pointerDragFinishedRef.current = false;
                    // Normal mode still uses the local pointer path for hand
                    // reordering; Pro mode is owned entirely by dnd-kit.
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    setDraggingCard(card);
                    setDragOffset({ x: 0, y: 0 });
                    dragStartYRef.current = event.clientY;
                    dragStartXRef.current = event.clientX;
                    setDropPlacement(null);
                  }
                }}
                onPointerUp={gameMode === 'pro' ? undefined : finishPointerDrag}
                ref={card === selectedCard ? selectedCardElementRef : undefined}
                data-hand-card={card}
                onDragStart={(event) => {
                  if (!canActAsCurrentPlayer) {
                    event.preventDefault();
                    return;
                  }

                  event.dataTransfer.setData('text/plain', card);
                  event.dataTransfer.effectAllowed = 'move';
                  beginHandDrag();
                  nativeDragRef.current = true;
                  setDraggingCard(card);
                  setDropPlacement(null);
                }}
                onDragOver={(event) => {
                  if (canActAsCurrentPlayer) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    updateDropPlacement(card, event);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const sourceCard = event.dataTransfer.getData('text/plain') || draggingCard;
                  if (sourceCard && canActAsCurrentPlayer) {
                    reorderDisplayHand(sourceCard, card, getDropSide(event));
                  }
                  nativeDragRef.current = false;
                  setDraggingCard(null);
                  setDragOffset({ x: 0, y: 0 });
                  setDropPlacement(null);
                }}
                onDragEnd={() => {
                  nativeDragRef.current = false;
                  setDropAction(null);
                  setDraggingCard(null);
                  setDragOffset({ x: 0, y: 0 });
                  setDropPlacement(null);
                }}
                style={{
                  '--card-index': index,
                  '--card-total': shownHand.length,
                  '--card-rotation': `${cardRotation}deg`,
                  '--card-translate-y': `${cardLift}px`,
                  '--deal-card-delay': `${index * DEAL_CARD_STAGGER_MS}ms`,
                  '--deal-card-duration': `${DEAL_CARD_DURATION_MS}ms`,
                  '--deal-card-translate-x': `${DEAL_CARD_TRANSLATE_X}px`,
                  '--deal-card-initial-scale': DEAL_CARD_INITIAL_SCALE,
                  '--deal-animation-elapsed': `${dealAnimationElapsedMs ?? 0}ms`,
                  '--drag-x': `${dragOffset.x}px`,
                  '--drag-y': `${dragOffset.y}px`,
                } as React.CSSProperties}
              >
                <CardFace card={card} />
              </div>
              </ProDraggableCard>
            );
          })}
          {gameMode !== 'pro' && !isSpectator && selectedCard && (
            <div ref={selectedActionsRef}>
              <PlayAndCancelBtn
                setSelectedCard={setSelectedCard}
                onCancel={onCancel}
                onClick={() => {
                  submitHandCard(selectedCard, 'play');
                }}
                buttonText={t('play')}
              />
            </div>
          )}
          {gameMode !== 'pro' && !isSpectator && selectedNegriCard && (
            <PlayAndCancelBtn
              setSelectedCard={setSelectedNegriCard}
              onCancel={onCancel}
              onClick={() => {
                submitHandCard(selectedNegriCard, 'negri');
              }}
              buttonText={t('negri')}
            />
          )}
        </div>
        <DragOverlay className={styles.dragOverlay} dropAnimation={null}>
          {gameMode === 'pro' && activeDragCard ? (
            <div className={`${styles.dragOverlayCard} ${dropAction === 'negri' ? styles.dragOverlayNegri : ''}`}>
              <CardFace card={activeDragCard} />
              {/* The held card covers the frame it is over, so the card itself
                  says that letting go sets the Negri. */}
              {dropAction === 'negri' && (
                <span className={styles.dragOverlayLabel}>{t('negri')}</span>
              )}
            </div>
          ) : null}
        </DragOverlay>
        </DndContext>
      );
    }

    if (revealedHand) {
      return (
        <div
          className={`${styles.otherPlayerHandContainer} ${styles.revealedHandContainer}`}
        >
          {revealedHand.map((card) => (
            <TakenCardPreview key={card} card={card} />
          ))}
        </div>
      );
    }

    return (
      <div className={styles.otherPlayerHandContainer}>
        {Array.from({ length: player.handCount }, (_, cardIndex) => (
          <div
            key={cardIndex}
            className={`${styles.cardFaceDown} ${dealAnimationElapsedMs !== null ? styles.dealingCard : ''}`}
            style={{
              '--card-index': cardIndex,
              '--card-total': player.handCount,
              '--deal-card-delay': `${cardIndex * DEAL_CARD_STAGGER_MS}ms`,
              '--deal-card-duration': `${DEAL_CARD_DURATION_MS}ms`,
              '--deal-card-translate-x': `${DEAL_CARD_TRANSLATE_X}px`,
              '--deal-card-initial-scale': DEAL_CARD_INITIAL_SCALE,
              '--deal-animation-elapsed': `${dealAnimationElapsedMs ?? 0}ms`,
            } as React.CSSProperties}
          >
            <CardFace faceDown />
          </div>
        ))}
      </div>
    );
  };

  const turnBadge = isCurrentTurn ? (
    <span
      className={`${styles.turnBadge} ${styles.avatarTurnBadge}`}
      role="img"
      aria-label={t('currentTurn')}
      title={t('currentTurn')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" />
        <path className={styles.clockHand} d="M12 12V5.75" />
        <circle className={styles.clockCenter} cx="12" cy="12" r="1.1" />
        <path d="M12 4.5v1M19.5 12h-1M12 19.5v-1M4.5 12h1" />
      </svg>
    </span>
  ) : null;

  const playerInfoContent = (
    <>
      <div className={styles.playerAvatar}>
        <PlayerAvatar
          player={player}
          size={isCurrentPlayer ? 'medium' : 'small'}
          showName={true}
        />
        {turnBadge}
      </div>
      {gamePhase && (
        <div className={styles.playerInfoBadges}>
          <span className={styles.takenCount}>
            {takenCountLabel}
          </span>
          <span
            className={`${styles.teamBadge} ${
              player.team === 0 ? styles.teamRedBadge : styles.teamBlackBadge
            }`}
          >
            {teamLabel}
          </span>
        </div>
      )}
      {gamePhase && isDisconnected && !player.isCOM && (
        <span
          className={styles.disconnectedBadge}
          title={tStatus('disconnectedNotice', { playerName: player.name })}
        >
          {tStatus('reconnecting')}
        </span>
      )}
      {canRevealBrokenHand && (
        <button
          className={styles.brokenButton}
          onClick={() => gameActions.revealBrokenHand(player.seatId)}
        >
          {t('revealBroken')}
        </button>
      )}
      {isRedealPending && (
        <span className={styles.redealPending} role="status">
          {t('redealPending')}
        </span>
      )}
    </>
  );
  const declarationBadge = playerDeclaration ? (
    <div className={styles.declarationBadge}>
      <span className={styles.declarationLabel}>{t('bid')}</span>
      <span className={styles.declarationValue}>
        <span
          aria-label={tBlow(playerDeclaration.trumpType)}
          className={styles.declarationSuit}
          data-trump={playerDeclaration.trumpType}
        >
          {tBlow(playerDeclaration.trumpType).replace(/（[^）]*）|\([^)]*\)/g, '').trim()}
        </span>
        <span className={styles.declarationPairs}>{playerDeclaration.numberOfPairs}</span>
      </span>
    </div>
  ) : null;
  const hasOwnSpecialCards = showNegriFrame || showOwnNegri || showOwnAgari;
  const ownSpecialCards = hasOwnSpecialCards ? (
    <div className={styles.ownSpecialCards} data-testid="own-special-cards">
      {showNegriFrame && (
        <>
          {showNegriGuide && (
            <span className={styles.negriGuide} role="status">
              {t('negriGuide')}
            </span>
          )}
          <div className={styles.ownSpecialCard}>
            <span className={styles.agariTakenLabel}>{t('negri')}</span>
            <div
              ref={negriTargetRef}
              className={`${styles.negriFrame} ${showNegriGuide ? styles.negriFrameGuided : ''} ${dropAction === 'negri' ? styles.negriFrameOver : ''} ${selectedNegriCard ? styles.negriFrameReady : ''}`}
              data-testid="negri-frame"
              data-over={dropAction === 'negri' || undefined}
              // Normal mode: a chosen card goes here on a tap, and a mouse drag
              // is a native one that the frame has to accept itself.
              onClick={selectedNegriCard
                ? () => submitHandCard(selectedNegriCard, 'negri')
                : undefined}
              onDragOver={(event) => {
                if (!shouldSelectNegri || !draggingCard) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropAction('negri');
                setDropPlacement(null);
              }}
              onDragLeave={() => setDropAction(null)}
              onDrop={(event) => {
                event.preventDefault();
                if (draggingCard) submitHandCard(draggingCard, 'negri');
                // The submitted card leaves the hand, so its own dragend may
                // never arrive.
                nativeDragRef.current = false;
                dragStartXRef.current = null;
                dragStartYRef.current = null;
                setDropAction(null);
                setDraggingCard(null);
                setDragOffset({ x: 0, y: 0 });
                setDropPlacement(null);
              }}
            >
              {showNegriGuide && !activeDragCard && !draggingCard && !selectedNegriCard && (
                <NegriGuideCard handCount={shownHand.length} />
              )}
            </div>
          </div>
        </>
      )}
      {showOwnNegri && ownNegriCard && (
        <div className={`${styles.ownSpecialCard} ${styles.ownNegriCard}`}>
          <span className={styles.agariTakenLabel}>{t('negri')}</span>
          <NegriCard
            negriCard={ownNegriCard}
            negriSeatId={player.seatId}
            currentSeatId={currentSeatId}
          />
        </div>
      )}
      {showOwnAgari && (
        <div className={styles.ownSpecialCard}>
          <span className={styles.agariTakenLabel}>{t('agari')}</span>
          <TakenCardPreview card={agariCard!} />
        </div>
      )}
    </div>
  ) : null;
  const hasBottomStatus = position === 'bottom' && Boolean(
    declarationBadge || hasOwnSpecialCards,
  );
  const bottomStatusZone = hasBottomStatus ? (
    <div className={styles.bottomStatusZone}>
      {declarationBadge}
      {ownSpecialCards}
    </div>
  ) : null;
  return (
    <div className={`${styles.playerPosition} ${styles[position]}`} data-player-hand>
      <div
        className={`${styles.playerInfo} ${hasBottomStatus ? styles.hasBottomStatus : ''} ${position === 'bottom' && hasOwnSpecialCards ? styles.hasOwnSpecialCards : ''}`}
        style={{ '--card-total': shownHand.length } as React.CSSProperties}
      >
        {position === 'bottom' ? bottomStatusZone : declarationBadge}
        <div className={styles.playerInfoGroup}>
          {isSpectator ? (
            <button
              type="button"
              className={`${styles.playerInfoContainer} ${styles.spectatorPerspectiveButton} ${isCurrentTurn ? styles.currentTurn : ''} ${isSpectatorPerspective ? styles.spectatorPerspective : ''}`}
              onClick={() => onSpectatorPerspectiveChange?.(player.seatId)}
              aria-pressed={isSpectatorPerspective}
              aria-label={`Switch spectator perspective to ${player.name}`}
              data-seat-id={player.seatId}
            >
              {playerInfoContent}
            </button>
          ) : (
            <div
              className={`${styles.playerInfoContainer} ${isCurrentTurn ? styles.currentTurn : ''}`}
              data-seat-id={player.seatId}
            >
              {playerInfoContent}
            </div>
          )}
          {isHost &&
            onReplaceWithCOM &&
            !isCurrentPlayer &&
            (isDisconnected || isIdle) &&
            !player.isCOM && (
              <div className={`${styles.statusPanel} ${styles.replaceWithComPanel}`}>
                <div className={styles.statusHeader}>{replaceWithComStatusLabel}</div>
                <button
                  type="button"
                  className={styles.replaceWithComButton}
                  onClick={() => onReplaceWithCOM(player.seatId)}
                >
                  {tStatus('replaceWithCom')}
                </button>
              </div>
            )}
          {showAgariPanel && position !== 'bottom' && (
            <div className={styles.agariTakenCard}>
              <span className={styles.agariTakenLabel}>{t('agari')}</span>
              <TakenCardPreview card={agariCard!} />
            </div>
          )}
          {ownNegriCard && position !== 'bottom' && (
            <div className={styles.negriSlot}>
              <NegriCard
                negriCard={ownNegriCard}
                negriSeatId={player.seatId}
                currentSeatId={currentSeatId}
              />
            </div>
          )}
        </div>
        {renderPlayerHand(isCurrentPlayer)}
        {(completedFields.length > 0 || (position === 'bottom' && gamePhase === 'play')) && (
          <div className={styles.completedFields}>
            <CompletedFields
              fields={completedFields}
            />
          </div>
        )}
      </div>
    </div>
  );
};
