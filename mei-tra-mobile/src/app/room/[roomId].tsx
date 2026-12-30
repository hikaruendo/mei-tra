import { useModalDismissGate } from '@/hooks/useModalDismissGate';
import { Text } from '@/components/ui/Text';
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { canTakeSeat } from "@meitra/game-client/joinable-seat";
import { useCallback, useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { GameBoard } from "@/components/game/GameBoard";
import { GameResultExperience } from "@/components/game/GameResultExperience";
import { WaitingRoom } from "@/components/game/WaitingRoom";
import { Button } from "@/components/ui/Button";
import { ConnectionBanner } from "@/components/ui/ConnectionBanner";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { ScreenTapBoundary } from "@/components/ui/ScreenTapBoundary";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/context/AuthContext";
import { useGame } from "@/context/GameContext";
import { useGameKeepAwake } from "@/hooks/useGameKeepAwake";
import { useGameHistory } from "@/hooks/useGameHistory";
import { themedStyles, useTheme } from '@/theme/themed';
import { t } from "@/i18n";
import { useLocale } from "@/context/LocaleContext";

export default function RoomScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  // Re-render this screen when the app language changes; t() is a bare
  // function and cannot trigger that on its own.
  useLocale();
  const router = useRouter();
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { user, loading } = useAuth();
  const {
    currentRoom,
    game,
    connectionStatus,
    currentSeatId,
    isHost,
    error,
    notice,
    recoveryNotice,
    refreshRooms,
    gameResult,
    closedRoomId,
    shuffleTeams,
    startGame,
    prepareRematch,
    confirmRoundResults,
    joinRoom,
    leaveRoom,
    declareBlow,
    passBlow,
    selectNegri,
    declareOpen,
    revealBrokenHand,
    playCardSelectionSound,
    playCancelSound,
    playHandReorderSound,
    playChomboCue,
    playCard,
    reportChombo,
    setupChomboScenario,
    selectBaseSuit,
    removePlayer,
    replaceWithCOM,
    updateTeamNames,
    updateComPersonality,
    clearFeedback,
    closeGameResult,
    firstTurnReveal,
    clearFirstTurnReveal,
    dealAnimationCue,
    pendingHandCard,
    pendingHandCardToField,
  } = useGame();

  useGameKeepAwake();
  const { blocked: resultBlocked, onPresent, onDismiss } = useModalDismissGate({});
  const onChomboPresent = useCallback(() => onPresent('ruling'), [onPresent]);
  const onChomboDismiss = useCallback(() => onDismiss('ruling'), [onDismiss]);

  const gameStarted = Boolean(
    game && game.gamePhase && game.gamePhase !== "waiting",
  );
  const historyRoomId = game?.roomId ?? currentRoom?.id ?? null;
  const history = useGameHistory(
    historyRoomId,
    gameStarted,
    game?.matchId,
  );
  const resolvedRoomId =
    roomId === "current" ? (currentRoom?.id ?? game?.roomId) : roomId;
  const roomMatches = Boolean(resolvedRoomId && currentRoom?.id === resolvedRoomId);
  const gameMatches = Boolean(resolvedRoomId && game?.roomId === resolvedRoomId);
  const wasInRoomRef = useRef(false);

  useEffect(() => {
    if (roomMatches || gameMatches) wasInRoomRef.current = true;
  }, [roomMatches, gameMatches]);

  const doLeave = useCallback(async () => {
    const didLeave = await leaveRoom();
    if (didLeave) {
      router.replace("/rooms");
    }
    return didLeave;
  }, [leaveRoom, router]);

  if (!loading && !user) {
    return <Redirect href="/sign-in" />;
  }

  if (loading || !user) {
    return (
      <Screen contentStyle={styles.center}>
        <ActivityIndicator color={colors.gold} size="large" />
        <Text accessibilityLiveRegion="polite" style={styles.loadingText}>
          {t("rooms.loadingAccount")}
        </Text>
      </Screen>
    );
  }

  // The server closes finished rooms (including spectator subscriptions).
  // Keep the result overlay if present, but leave this route once its room is
  // gone; otherwise the spectator sees "restoring" forever.
  const serverClosedThisRoom = Boolean(
    closedRoomId && (roomId === "current" || closedRoomId === roomId),
  );
  if (
    (wasInRoomRef.current || serverClosedThisRoom) &&
    !roomMatches &&
    !gameMatches &&
    !gameResult
  ) {
    return <Redirect href="/rooms" />;
  }

  if (!roomMatches && !gameMatches && !gameResult) {
    return (
      <Screen contentStyle={styles.center}>
        <ActivityIndicator color={colors.gold} size="large" />
        <Text style={styles.loadingText}>
          {connectionStatus === "connected"
            ? t("room.restoring")
            : t("room.reconnecting")}
        </Text>
        <Button sound="back" variant="ghost" onPress={() => router.replace("/rooms")}>
          {t("room.backToRooms")}
        </Button>
      </Screen>
    );
  }

  const isWaiting =
    !gameMatches || !game || game.gamePhase === "waiting" || !game.gamePhase;
  const actionsDisabled = connectionStatus !== "connected";

  return (
    <ScreenTapBoundary>
      <Screen>
        {connectionStatus !== "connected" ? (
          <ConnectionBanner
            onRetry={refreshRooms}
            retryLabel={t("room.retryConnect")}
            status={connectionStatus}
          />
        ) : null}
        <FeedbackBanner
          error={recoveryNotice ? null : error}
          notice={recoveryNotice ?? notice}
          onDismiss={clearFeedback}
        />
        {isWaiting && currentRoom ? (
          <WaitingRoom
            actionsDisabled={actionsDisabled}
            currentSeatId={currentSeatId}
            isHost={isHost}
            onLeave={doLeave}
            onRemovePlayer={removePlayer}
            onReplaceWithCOM={replaceWithCOM}
            onShuffle={shuffleTeams}
            onStart={startGame}
            onUpdateTeamNames={updateTeamNames}
            onUpdateComPersonality={updateComPersonality}
            room={currentRoom}
          />
        ) : game ? (
          <GameBoard
            actionsDisabled={actionsDisabled}
            game={game}
            isHost={isHost}
            onDeclare={declareBlow}
            onConfirmRoundResults={confirmRoundResults}
            onJoin={
              game.isSpectator && canTakeSeat(game.joinSeatOwnerIds, user.id)
                ? () => joinRoom(game.roomId)
                : undefined
            }
            onLeave={() => void doLeave()}
            onPass={passBlow}
            onPlayCard={playCard}
            onReportChombo={reportChombo}
            onSetupChomboScenario={setupChomboScenario}
            onReplaceWithCOM={replaceWithCOM}
            onSelectBaseSuit={selectBaseSuit}
            onSelectNegri={selectNegri}
            onDeclareOpen={declareOpen}
            onRevealBrokenHand={revealBrokenHand}
            onCardSelection={playCardSelectionSound}
            onCancel={playCancelSound}
            onHandReorder={playHandReorderSound}
            onChomboCue={playChomboCue}
            onChomboPresent={onChomboPresent}
            onChomboDismiss={onChomboDismiss}
            history={history}
            roomId={resolvedRoomId}
            firstTurnReveal={firstTurnReveal}
            onFirstTurnRevealDone={clearFirstTurnReveal}
            dealAnimationCue={dealAnimationCue}
            pendingHandCard={pendingHandCard}
            pendingFieldCard={pendingHandCardToField ? pendingHandCard : null}
          />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={colors.gold} size="large" />
          </View>
        )}
        {gameResult && !resultBlocked ? (
          <GameResultExperience
            result={gameResult}
            onRematch={isHost && !game?.isSpectator ? startGame : undefined}
            onPrepareRematch={isHost && !game?.isSpectator ? prepareRematch : undefined}
            waitingForHost={!isHost && !game?.isSpectator}
            showTableBackdrop={Boolean(game)}
            onClose={() => {
              // leaveRoom reads the room before closeGameResult clears it.
              void leaveRoom();
              closeGameResult();
              router.replace("/rooms");
            }}
            onRegister={
              user.isAnonymous
                ? () => {
                    void leaveRoom();
                    closeGameResult();
                    router.push("/upgrade-account");
                  }
                : undefined
            }
          />
        ) : null}
      </Screen>
    </ScreenTapBoundary>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
  },
  loadingText: {
    color: colors.text,
    fontSize: 17,
    textAlign: "center",
  },
}));
