import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Player, GamePhase, TrumpType, Field, CompletedField, BlowAction, BlowDeclaration, TeamScores, GameActions, TeamNames, FirstTurnReveal } from '@/types/game.types';
import { GameField } from '@/components/game/GameField';
import { GameInfo } from '@/components/game/GameInfo';
import { GameDock } from '@/components/game/GameDock';
import styles from './index.module.scss';
import { PlayerHand } from '@/components/game/PlayerHand';
import { GameControls } from '@/components/game/GameControls';
import { ChomboConfirmation } from '@/components/game/ChomboConfirmation';
import { RoundSettlementPanel } from '@/components/game/RoundSettlementPanel';
import { BlowControls } from '@/components/game/BlowControls';
import { BlowSpectatorPanel } from '@/components/game/BlowSpectatorPanel';
import { ChomboReportPanel } from '@/components/game/ChomboReportPanel';
import { ConfirmModal } from '@/components/shared/ConfirmModal';
import { getSeatOrderWithSelfBottom, type SeatPosition } from '@/lib/utils/tableOrder';
import { usePreloadCards } from '@/hooks/usePreloadCards';
import { StartPlayerJanken, type RevealSeat } from '@/components/game/StartPlayerJanken';
import { useFirstTurnReveal } from '@/components/game/StartPlayerJanken/useFirstTurnReveal';
import { asSeatId } from '@contracts/ids';
import type { DealAnimationCue } from '@meitra/game-client/deal-animation';
import type { RoundSettlement } from '@contracts/game';
import type { GameMode } from '@contracts/room';
import {
  EMPTY_HAND,
  faceUpHandForSeat,
} from '@meitra/game-client/face-up-hand';

interface GameTableProps {
  whoseTurn: string | null;
  gamePhase: GamePhase | null;
  currentTrump: TrumpType | null;
  currentField: Field | null;
  players: Player[];
  negriCard: string | null;
  negriSeatId?: string | null;
  completedFields: CompletedField[];
  revealedAgari: string | null;
  gameActions: GameActions;
  blowDeclarations: BlowDeclaration[];
  blowActionHistory: BlowAction[];
  currentHighestDeclaration: BlowDeclaration | null;
  selectedTrump: TrumpType | null;
  setSelectedTrump: (trump: TrumpType | null) => void;
  numberOfPairs: number;
  setNumberOfPairs: (pairs: number) => void;
  teamScores: TeamScores;
  roundSettlement?: RoundSettlement | null;
  currentSeatId: string | null;
  currentRoomId: string | null;
  currentMatchId?: string | null;
  idleSeatIds?: string[];
  disconnectedSeatIds?: string[];
  pointsToWin: number;
  gameMode: GameMode;
  openDeclared?: boolean;
  openResolved?: boolean;
  revealedHands?: Partial<Record<string, string[]>>;
  ownHand?: string[];
  spectatorHands?: Partial<Record<string, string[]>>;
  teamNames?: TeamNames;
  // Waiting-room props (shown before game starts)
  isWaiting?: boolean;
  isHost?: boolean;
  isSpectator?: boolean;
  /** Set only while a spectator can take a COM seat. */
  onJoin?: () => void;
  joinDisabled?: boolean;
  onStart?: () => void;
  onLeave?: () => void;
  /** Replaces the leave button above the table. */
  infoActions?: React.ReactNode;
  /** Drawn in the middle of the score bar. */
  infoCenter?: React.ReactNode;
  onReplaceWithCOM?: (seatId: string) => void;
  firstTurnReveal?: FirstTurnReveal | null;
  onFirstTurnRevealDone?: () => void;
  dealAnimationCue?: DealAnimationCue | null;
  onCardSelection?: () => void;
  onCancel?: () => void;
  onHandReorder?: () => void;
  onChomboCue?: (correct: boolean) => void;
  pendingHandCard?: string | null;
  /** The same card when it was played, drawn on the field until the server answers. */
  pendingFieldCard?: string | null;
}


const noop = () => {};
const EMPTY_SPECTATOR_HANDS: Partial<Record<string, string[]>> = {};

export const GameTable: React.FC<GameTableProps> = ({
  whoseTurn,
  gamePhase,
  currentTrump,
  currentField,
  players,
  negriCard,
  negriSeatId = null,
  completedFields,
  revealedAgari,
  gameActions,
  blowDeclarations,
  blowActionHistory,
  currentHighestDeclaration,
  selectedTrump,
  setSelectedTrump,
  numberOfPairs,
  setNumberOfPairs,
  teamScores,
  roundSettlement = null,
  currentSeatId,
  currentRoomId,
  currentMatchId,
  pointsToWin,
  gameMode,
  openDeclared = false,
  openResolved = false,
  revealedHands = {},
  ownHand = EMPTY_HAND,
  spectatorHands = EMPTY_SPECTATOR_HANDS,
  teamNames,
  idleSeatIds = [],
  disconnectedSeatIds = [],
  isWaiting = false,
  isHost = false,
  isSpectator = false,
  onJoin,
  joinDisabled = false,
  onStart,
  onLeave,
  infoActions,
  infoCenter,
  onReplaceWithCOM,
  firstTurnReveal = null,
  onFirstTurnRevealDone,
  dealAnimationCue = null,
  onCardSelection = noop,
  onCancel = noop,
  onHandReorder = noop,
  onChomboCue = noop,
  pendingHandCard = null,
  pendingFieldCard = null,
}) => {
  const tRoot = useTranslations();
  usePreloadCards();
  const [spectatorPerspectiveSeatId, setSpectatorPerspectiveSeatId] =
    useState<string | null>(null);
  const [openConfirmOpen, setOpenConfirmOpen] = useState(false);

  const hostSeatId = players.find((player) => player.isHost)?.seatId ?? players[0]?.seatId ?? null;
  const tablePerspectiveSeatId = isSpectator
    ? spectatorPerspectiveSeatId ?? hostSeatId
    : currentSeatId;
  const perspectivePlayerTeam = players.find(
    (player) => player.seatId === tablePerspectiveSeatId,
  )?.team ?? 0;
  const viewerHandSize = currentSeatId ? ownHand.length : undefined;
  const faceUpHandFor = (seatId: string): string[] | undefined =>
    seatId === tablePerspectiveSeatId
      ? faceUpHandForSeat({
          seatId,
          viewerSeatId: currentSeatId,
          isSpectator,
          ownHand,
          spectatorHands,
        })
      : undefined;
  const canDeclareOpen =
    gameMode === 'pro' &&
    gamePhase === 'play' &&
    !isSpectator &&
    whoseTurn === currentSeatId &&
    !pendingHandCard &&
    !currentField?.isComplete &&
    !currentField?.playedBySeatIds.some((seatId) => seatId === currentSeatId) &&
    !openDeclared &&
    !openResolved &&
    Boolean(currentSeatId && currentHighestDeclaration) &&
    viewerHandSize !== undefined &&
    viewerHandSize > 0;
  // Shown for every seated player during pro play, even when nobody can be
  // reported (the panel then says why), so the entry does not come and go
  // with who is sitting at the table.
  const chomboReport =
    gameMode === 'pro' &&
    gamePhase === 'play' &&
    !isSpectator &&
    currentSeatId ? (
      <ChomboReportPanel
        players={players}
        currentSeatId={currentSeatId}
        onReport={gameActions.reportChombo}
      />
    ) : undefined;

  // Another seat's open or the last card leaving the hand takes the action
  // away; a confirmation left on screen would then send an open the server
  // refuses.
  useEffect(() => {
    if (!canDeclareOpen) setOpenConfirmOpen(false);
  }, [canDeclareOpen]);

  useEffect(() => {
    if (!isSpectator) {
      if (spectatorPerspectiveSeatId) {
        setSpectatorPerspectiveSeatId(null);
      }
      return;
    }

    const hasSelectedPerspective = players.some(
      (player) => player.seatId === spectatorPerspectiveSeatId,
    );
    if (!hasSelectedPerspective) {
      setSpectatorPerspectiveSeatId(hostSeatId);
    }
  }, [hostSeatId, isSpectator, players, spectatorPerspectiveSeatId]);

  // Consistent table order for all players, self is always bottom
  const orderedPlayers = getSeatOrderWithSelfBottom(
    players,
    tablePerspectiveSeatId || '',
  );
  const positions: SeatPosition[] = ['bottom', 'left', 'top', 'right'];

  const revealSeats: RevealSeat[] = orderedPlayers.flatMap((player) =>
    player ? [{ seatId: player.seatId, name: player.name }] : [],
  );
  // Without the completion callback the reveal could never report itself done
  // and the overlay would stay up forever, so it only arms when both arrive.
  const armedReveal = onFirstTurnRevealDone ? firstTurnReveal : null;
  const { step: revealStep, highlightSeatId } = useFirstTurnReveal({
    reveal: armedReveal,
    seatIds: revealSeats.map((seat) => seat.seatId),
    onDone: onFirstTurnRevealDone ?? noop,
  });

  if (!players || players.length === 0) {
    return null;
  }

  // During waiting, fill undefined slots with COM placeholders
  const createCOMSlot = (idx: number): Player => ({
    socketId: `com-${idx}`,
    seatId: asSeatId(`com-${idx}`),
    name: 'COM',
    team: (idx % 2) as Player['team'],
    handCount: 0,
    isCOM: true,
  });

  // The fixed blow panel can cover the header on small screens, so the button
  // moves into the panel while it is shown.
  const blowPanelShown = gamePhase === 'blow' && !revealStep;
  const joinButton = onJoin && (
    <button
      className={styles.joinButton}
      disabled={joinDisabled}
      onClick={onJoin}
      type="button"
    >
      {tRoot('room.join')}
    </button>
  );

  return (
    <div className={styles.gameTable}>
      {!isWaiting && (
        <GameInfo
          teamScores={teamScores}
          pointsToWin={pointsToWin}
          teamNames={teamNames}
          actionSlot={
            currentRoomId ? (onLeaveRequest) => (
              <GameDock
                roomId={currentRoomId}
                matchId={currentMatchId ?? undefined}
                gameStarted={!isWaiting}
                currentTrump={currentTrump}
                gamePhase={gamePhase}
                players={players}
                teamNames={teamNames}
                gameMode={gameMode}
                chomboReport={chomboReport}
                onSetupChomboScenario={
                  gameMode === 'pro' &&
                  !isSpectator &&
                  process.env.NODE_ENV !== 'production' &&
                  (gamePhase === 'blow' || gamePhase === 'play')
                    ? gameActions.setupChomboScenario
                    : undefined
                }
                onOpenRequest={
                  canDeclareOpen ? () => setOpenConfirmOpen(true) : undefined
                }
                onLeaveRequest={onLeaveRequest}
              />
            ) : undefined
          }
          actions={infoActions}
          center={infoCenter ?? (blowPanelShown ? undefined : joinButton)}
          onLeave={onLeave}
        />
      )}

      {/* The fixed blow panel sits above the table; hold it back while the
          reveal plays so the animation is not covered. */}
      {gamePhase && !revealStep && (
        <GameControls
          gamePhase={gamePhase}
          renderBlowControls={() => {
            if (isSpectator) {
              return (
                <BlowSpectatorPanel
                  whoseTurn={whoseTurn}
                  blowDeclarations={blowDeclarations}
                  blowActionHistory={blowActionHistory}
                  currentHighestDeclaration={currentHighestDeclaration}
                  players={players}
                  action={joinButton}
                />
              );
            }

            return (
              <BlowControls
                isCurrentPlayer={currentSeatId === whoseTurn}
                whoseTurn={whoseTurn}
                selectedTrump={selectedTrump}
                setSelectedTrump={setSelectedTrump}
                numberOfPairs={numberOfPairs}
                setNumberOfPairs={setNumberOfPairs}
                declareBlow={gameActions.declareBlow}
                passBlow={gameActions.passBlow}
                blowDeclarations={blowDeclarations}
                blowActionHistory={blowActionHistory}
                currentHighestDeclaration={currentHighestDeclaration}
                players={players}
              />
            );
          }}
        />
      )}

      <div className={styles.playerPositions}>
        {orderedPlayers.map((player, idx) => {
          const resolvedPlayer = player ?? (isWaiting ? createCOMSlot(idx) : null);
          if (!resolvedPlayer) return null;
          const player_ = resolvedPlayer;

          const position = positions[idx];
          const currentPlayerTeam = isSpectator
            ? perspectivePlayerTeam
            : players.find(p => p.seatId === currentSeatId)?.team ?? 0;

          // Show all team's completed fields only for bottom player
          const teamCompletedFields = position === 'bottom'
            ? completedFields.filter(field => field.winnerTeam === currentPlayerTeam)
            : [];
          const takenCount = completedFields.filter(
            (field) => field.winnerTeam === player_.team,
          ).length;

          return (
            <PlayerHand
              key={player_.seatId}
              player={player_}
              isCurrentTurn={
                whoseTurn === player_.seatId ||
                highlightSeatId === player_.seatId
              }
              negriCard={negriCard}
              negriSeatId={negriSeatId}
              gamePhase={gamePhase}
              whoseTurn={whoseTurn}
              gameActions={gameActions}
              position={positions[idx]}
              agariCard={revealedAgari || undefined}
              currentHighestDeclaration={currentHighestDeclaration || undefined}
              hasActedInBlow={
                Boolean(player_.isPasser) ||
                blowDeclarations.some(
                  (declaration) => declaration.seatId === player_.seatId,
                ) ||
                blowActionHistory.some(
                  (action) => action.seatId === player_.seatId,
                )
              }
              revealedHand={revealedHands[player_.seatId]}
              openDeclared={openDeclared}
              faceUpHand={faceUpHandFor(player_.seatId)}
              completedFields={teamCompletedFields}
              completedFieldCount={completedFields.length}
              currentSeatId={tablePerspectiveSeatId || ''}
              currentMatchId={currentMatchId}
              currentField={currentField}
              currentTrump={currentTrump}
              gameMode={gameMode}
              takenCount={takenCount}
              teamNames={teamNames}
              isHost={isHost}
              isIdle={idleSeatIds.includes(player_.seatId)}
              isDisconnected={disconnectedSeatIds.includes(player_.seatId)}
              isSpectator={isSpectator}
              isSpectatorPerspective={
                isSpectator && tablePerspectiveSeatId === player_.seatId
              }
              onSpectatorPerspectiveChange={
                isSpectator ? setSpectatorPerspectiveSeatId : undefined
              }
              onReplaceWithCOM={onReplaceWithCOM}
              dealAnimationCue={dealAnimationCue}
              onCardSelection={onCardSelection}
              onCancel={onCancel}
              onHandReorder={onHandReorder}
              pendingHandCard={
                player_.seatId === currentSeatId ? pendingHandCard : null
              }
            />
          );
        })}

        {gamePhase === 'round-end' ? roundSettlement?.scorePending ? null : (
          <div className={`${styles.waitingCenter} ${styles.resultsCenter}`} data-game-area="round-result">
            {roundSettlement ? (
              <RoundSettlementPanel
                settlement={roundSettlement}
                teamNames={teamNames}
              />
            ) : (
              <p className={styles.waitingText}>{tRoot('game.roundResultsReady')}</p>
            )}
            {isHost && !isSpectator ? (
              <button className={styles.startButton} onClick={gameActions.confirmRoundResults}>
                {tRoot(roundSettlement?.scorePending ? 'game.confirmChombo' : 'game.continueNextRound')}
              </button>
            ) : (
              <p className={styles.waitingText}>{tRoot('game.waitingForRoundHost')}</p>
            )}
          </div>
        ) : isWaiting ? (
          // Waiting room: show Start/Leave controls in the center field area
          <div className={styles.waitingCenter}>
            {isHost ? (
              <button className={styles.startButton} onClick={onStart}>
                {tRoot('room.start')}
              </button>
            ) : (
              <p className={styles.waitingText}>{tRoot('room.waitingForHost')}</p>
            )}
            <button className={styles.leaveButton} onClick={onLeave}>
              {tRoot('common.leave')}
            </button>
          </div>
        ) : (
          <>
            <GameField
              currentField={currentField}
              pendingFieldCard={isSpectator ? null : pendingFieldCard}
              players={players}
              onBaseSuitSelect={gameActions.selectBaseSuit}
              isCurrentPlayer={!isSpectator && currentSeatId === whoseTurn}
              currentSeatId={tablePerspectiveSeatId || ''}
            />
          </>
        )}

        {revealStep && armedReveal && (
          <StartPlayerJanken
            step={revealStep}
            seats={revealSeats}
            lastBlowSeatId={armedReveal.lastBlowSeatId}
          />
        )}
      </div>

      <ChomboConfirmation
        players={players}
        scope={currentMatchId ?? currentRoomId ?? ''}
        phase={gamePhase}
        settlement={roundSettlement}
        teamNames={teamNames}
        canConfirm={isHost && !isSpectator}
        onConfirm={gameActions.confirmRoundResults}
        onCue={onChomboCue}
      />
      {/* オープン宣言は取り消せないため、実行前に確認する。 */}
      <ConfirmModal
        isOpen={openConfirmOpen}
        title={tRoot('game.openConfirmTitle')}
        message={tRoot('game.openConfirmMessage')}
        confirmText={tRoot('game.openConfirm')}
        onConfirm={() => {
          setOpenConfirmOpen(false);
          gameActions.declareOpen();
        }}
        onCancel={() => setOpenConfirmOpen(false)}
      />
    </div>
  );
};
