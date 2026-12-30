'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { GameTable } from '@/components/game/GameTable';
import { ChatDock } from '@/components/social/ChatDock';
import { PreGameTable } from '@/components/game/PreGameTable';
import { Notification } from '@/components/shared/Notification';
import { Navigation } from '@/components/layout/Navigation';
import { Footer } from '@/components/layout/Footer';
import { useGame } from '@/hooks/useGame';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { RoomList } from '@/components/room/RoomList';
import { LandingPage } from '@/components/landing/LandingPage';
import { AuthModal } from '@/components/auth/AuthModal';
import { GuestSignInModal } from '@/components/auth/GuestSignInModal';
import { UpgradeAccountModal } from '@/components/auth/UpgradeAccountModal';
import { GameResultExperience } from '@/components/game/GameResultExperience';
import { useAuth } from '@/hooks/useAuth';
import { useBgmTable } from '@/contexts/BgmContext';
import { isAnyTeamAtReach } from '@/lib/bgm-track';
import styles from './index.module.css';

export const dynamic = 'force-dynamic';

export default function Home() {
  const t = useTranslations('game');
  const { user, loading: authLoading } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const gameState = useGame();
  useBgmTable({
    playing: Boolean((gameState?.gameStarted || gameState?.paused) && gameState.gamePhase),
    settling: gameState?.gamePhase === 'round-end' || Boolean(gameState?.roundSettlement),
    reach: Boolean(gameState?.teamScores && isAnyTeamAtReach(gameState.teamScores, gameState.pointsToWin ?? 0)),
    showingResult: Boolean(gameState?.gameResult),
  });

  const openAuthModal = (mode: 'signin' | 'signup') => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  if (authLoading) {
    return (
      <>
        <Navigation gameStarted={false} />
        <main className={styles.main}>
          <div className={styles.loadingContainer}>
            <div className={styles.loadingSpinner}></div>
            <span className={styles.loadingText}>{t('initializing')}</span>
          </div>
        </main>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Navigation gameStarted={false} />
        <LandingPage
          onLoginClick={() => openAuthModal('signin')}
          onSignupClick={() => openAuthModal('signup')}
          onGuestClick={() => setIsGuestModalOpen(true)}
        />
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          initialMode={authMode}
        />
        <GuestSignInModal
          isOpen={isGuestModalOpen}
          onClose={() => setIsGuestModalOpen(false)}
        />
      </>
    );
  }

  // Always show UI - only show loading overlay if truly necessary
  if (!gameState) {
    return (
      <>
        <Navigation gameStarted={false} />
        <main className={styles.main}>
          <div className={styles.loadingContainer}>
            <div className={styles.loadingSpinner}></div>
            <span className={styles.loadingText}>{t('initializing')}</span>
          </div>
        </main>
      </>
    );
  }

  const {
    gameStarted = false,
    gamePhase = null,
    whoseTurn = null,
    currentTrump = null,
    currentField = null,
    players = [],
    pendingHandCard = null,
    pendingFieldCard = null,
    negriCard = null,
    negriSeatId = null,
    completedFields = [],
    revealedAgari = null,
    revealedHands = {},
    ownHand,
    spectatorHands,
    openDeclared = false,
    openResolved = false,
    gameActions,
    blowDeclarations = [],
    blowActionHistory = [],
    currentHighestDeclaration = null,
    selectedTrump = null,
    setSelectedTrump,
    numberOfPairs = 0,
    setNumberOfPairs,
    teamScores = { 0: { deal: 0, blow: 0, play: 0, total: 0 }, 1: { deal: 0, blow: 0, play: 0, total: 0 } },
    roundSettlement = null,
    currentSeatId = null,
    notification,
    setNotification,
    gameResult = null,
    closeGameResult = () => {},
    currentRoomId = null,
    currentMatchId = null,
    isHost = false,
    isSpectator = false,
    joinWatchedGame,
    isJoiningGame = false,
    teamNames,
    startGame,
    prepareRematch,
    shuffleTeams,
    updateTeamNames,
    comPersonalities,
    updateComPersonality,
    removePlayerFromRoom,
    replacePlayerWithCOM,
    idleSeatIds = [],
    disconnectedSeatIds = [],
    paused = false,
    pointsToWin = 0,
    gameMode = 'normal',
    isConnected = false,
    isConnecting = false,
    users = [],
    socket = null,
    firstTurnReveal = null,
    clearFirstTurnReveal,
    dealAnimationCue = null,
    playCardSelectionSound = () => {},
    playCancelSound = () => {},
    playHandReorderSound = () => {},
    playChomboCue = () => {},
  } = gameState;

  // Type guard to ensure gameActions exists
  if (!gameActions || !setSelectedTrump || !setNumberOfPairs || !setNotification) {
    return (
      <>
        <Navigation gameStarted={false} />
        <main className={styles.main}>
          <div className={styles.loadingContainer}>
            <div className={styles.loadingSpinner}></div>
            <span className={styles.loadingText}>
              {t('initializingActions')}
            </span>
          </div>
        </main>
      </>
    );
  }

  const handleLeaveRoom = () => {
    // The server refuses a leave while it is seating this spectator.
    if (isJoiningGame) return;
    if (socket && currentRoomId && isSpectator) {
      socket.emit('leave-watch-room', { roomId: currentRoomId });
      return;
    }

    if (socket && currentRoomId && currentSeatId) {
      socket.emit('leave-room', { roomId: currentRoomId });
    }
  };

  const handleResultClose = () => {
    if (isJoiningGame) return;
    handleLeaveRoom();
    closeGameResult();
  };

  return (
    <ProtectedRoute requireAuth={true}>
      <Navigation gameStarted={gameStarted} inRoom={!!currentRoomId} />
      <main className={styles.main}>
        {notification && (
          <Notification
            message={notification.message}
            type={notification.type}
            persistent={notification.persistent}
            closeLabel={t('closeNotification')}
            onClose={() => setNotification(null)}
          />
        )}
        {gameResult && (
          <GameResultExperience
            result={gameResult}
            onRematch={isHost && !isSpectator ? startGame : undefined}
            onPrepareRematch={isHost && !isSpectator ? prepareRematch : undefined}
            waitingForHost={!isHost && !isSpectator}
            onClose={handleResultClose}
            onRegister={user?.isAnonymous ? () => {
              if (isJoiningGame) return;
              handleResultClose();
              setIsUpgradeModalOpen(true);
            } : undefined}
          />
        )}
        <UpgradeAccountModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
        />
        {paused ? (
          <div className={styles.paused}>
            {t('paused')}
          </div>
        ) : (
          <>
            {/* ① RoomList: 部屋に入っていない && ゲーム未開始 */}
            {!currentRoomId && !gameStarted && (
              <div>
                <RoomList
                  isConnected={isConnected}
                  isConnecting={isConnecting}
                  users={users}
                  currentSeatId={currentSeatId}
                />
                <Footer />
              </div>
            )}

            {/* ② PreGameTable: 待機中 / GameTable: ゲーム中 */}
            {currentRoomId && (
              <div className={`${styles.gameWrapper} ${gameStarted ? styles.activeGameWrapper : ''}`}>
                {!gameStarted ? (
                  <PreGameTable
                    players={players}
                    currentSeatId={currentSeatId}
                    isHost={isHost}
                    onStart={startGame}
                    onLeave={handleLeaveRoom}
                    chat={<ChatDock roomId={currentRoomId} placement="waiting" />}
                    shuffleTeams={shuffleTeams}
                    teamNames={teamNames}
                    onUpdateTeamNames={updateTeamNames}
                    comPersonalities={comPersonalities}
                    onUpdateComPersonality={updateComPersonality}
                    onRemovePlayer={removePlayerFromRoom}
                  />
                ) : (
                <GameTable
                  whoseTurn={whoseTurn}
                  gamePhase={gamePhase}
                  currentTrump={currentTrump}
                  currentField={currentField}
                  players={players}
                  negriCard={negriCard}
                  negriSeatId={negriSeatId}
                  completedFields={completedFields}
                  revealedAgari={revealedAgari}
                  gameActions={gameActions}
                  blowDeclarations={blowDeclarations}
                  blowActionHistory={blowActionHistory}
                  currentHighestDeclaration={currentHighestDeclaration}
                  selectedTrump={selectedTrump}
                  setSelectedTrump={setSelectedTrump}
                  numberOfPairs={numberOfPairs}
                  setNumberOfPairs={setNumberOfPairs}
                  teamScores={teamScores}
                  roundSettlement={roundSettlement}
                  currentSeatId={currentSeatId}
                  currentRoomId={currentRoomId}
                  currentMatchId={currentMatchId}
                  isHost={isHost}
                  isSpectator={isSpectator}
                  onJoin={joinWatchedGame}
                  joinDisabled={!isConnected || isJoiningGame}
                  teamNames={teamNames}
                  idleSeatIds={idleSeatIds}
                  disconnectedSeatIds={disconnectedSeatIds}
                  pointsToWin={pointsToWin}
                  gameMode={gameMode}
                  openDeclared={openDeclared}
                  openResolved={openResolved}
                  revealedHands={revealedHands}
                  ownHand={ownHand}
                  spectatorHands={spectatorHands}
                  onLeave={handleLeaveRoom}
                  onReplaceWithCOM={replacePlayerWithCOM}
                  firstTurnReveal={firstTurnReveal}
                  onFirstTurnRevealDone={clearFirstTurnReveal}
                  dealAnimationCue={dealAnimationCue}
                  onCardSelection={playCardSelectionSound}
                  onCancel={playCancelSound}
                  onHandReorder={playHandReorderSound}
                  onChomboCue={playChomboCue}
                  pendingHandCard={pendingHandCard}
                  pendingFieldCard={pendingFieldCard}
                />
                )}
              </div>
            )}
          </>
        )}
      </main>
    </ProtectedRoute>
  );
}
