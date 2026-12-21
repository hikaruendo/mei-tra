import {
  TUTORIAL_POINTS_TO_WIN,
  TUTORIAL_START,
  TUTORIAL_STEPS,
  buildTutorialTable,
  fillTutorialText,
  isAutoplayDone,
  isExpectedAction,
  tutorialAutoplayDelay,
  tutorialSeatId,
  type TutorialAction,
  type TutorialProgress,
} from '@meitra/game-client/tutorial';
import en from '@meitra/game-client/tutorial/copy/en.json';
import ja from '@meitra/game-client/tutorial/copy/ja.json';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GameBoard } from '@/components/game/GameBoard';
import { TutorialAnchorProvider } from '@/components/tutorial/TutorialAnchors';
import { TutorialCoach } from '@/components/tutorial/TutorialCoach';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ScreenTapBoundary } from '@/components/ui/ScreenTapBoundary';
import { Text } from '@/components/ui/Text';
import { useLocale } from '@/context/LocaleContext';
import { confirmAction } from '@/lib/confirm-action';
import { colors } from '@/theme/colors';
import type { MobileGameSnapshot } from '@/types/game';

const BANNER_MS = 3200;
const SELF_SEAT_ID = tutorialSeatId('you');

export default function TutorialScreen() {
  const { locale } = useLocale();
  const router = useRouter();
  const copy = locale === 'ja' ? ja : en;

  const [progress, setProgress] = useState<TutorialProgress>(TUTORIAL_START);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [finished, setFinished] = useState(false);

  const step = TUTORIAL_STEPS[progress.stepIndex];
  const table = useMemo(() => buildTutorialTable(progress, copy.names), [progress, copy.names]);
  const autoplaying = !isAutoplayDone(progress);

  const showBanner = useCallback((text: string) => {
    setBanner({ text, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    if (!autoplaying || finished) return;
    const timer = setTimeout(() => {
      setProgress((current) =>
        current.stepIndex === progress.stepIndex
          ? { ...current, autoplayed: current.autoplayed + 1 }
          : current,
      );
    }, tutorialAutoplayDelay(progress.stepIndex, progress.autoplayed));
    return () => clearTimeout(timer);
  }, [autoplaying, finished, progress]);

  const goToStep = useCallback((stepIndex: number) => {
    setProgress({ stepIndex, autoplayed: 0 });
    setMinimized(false);
  }, []);

  const goNext = useCallback(() => {
    if (step.expect || autoplaying) return;
    if (progress.stepIndex < TUTORIAL_STEPS.length - 1) goToStep(progress.stepIndex + 1);
  }, [autoplaying, goToStep, progress.stepIndex, step.expect]);

  const handleAction = useCallback(
    (action: TutorialAction) => {
      if (autoplaying || !isExpectedAction(step, action)) {
        showBanner(copy.ui.wrongAction);
        return;
      }
      setBanner(null);
      if (progress.stepIndex === TUTORIAL_STEPS.length - 1) {
        setFinished(true);
        return;
      }
      goToStep(progress.stepIndex + 1);
    },
    [autoplaying, copy.ui.wrongAction, goToStep, progress.stepIndex, showBanner, step],
  );

  const refuse = useCallback(() => showBanner(copy.ui.wrongAction), [copy.ui.wrongAction, showBanner]);

  const restart = useCallback(() => {
    setFinished(false);
    setBanner(null);
    goToStep(0);
  }, [goToStep]);

  const confirmRestart = () =>
    confirmAction({
      title: copy.ui.restartConfirmTitle,
      message: copy.ui.restartConfirmMessage,
      confirmLabel: copy.ui.restartConfirm,
      onConfirm: restart,
    });

  const exit = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const game: MobileGameSnapshot = {
    roomId: 'tutorial',
    players: table.players,
    ownHand: table.hand,
    spectatorHands: {},
    gamePhase: table.phase,
    currentField: table.field,
    currentTurnSeatId: table.whoseTurn,
    blowState: {
      currentTrump: table.trump,
      currentHighestDeclaration: table.highestDeclaration,
      declarations: table.declarations,
      actionHistory: table.blowActions,
      lastPasserSeatId: null,
      isRoundCancelled: false,
      currentBlowIndex: 0,
    },
    teamScores: table.teamScores,
    roundSettlement: table.settlement,
    youSeatId: SELF_SEAT_ID,
    isSpectator: false,
    negriCard: table.negriCard,
    negriSeatId: table.negriCard ? SELF_SEAT_ID : null,
    revealedAgari: table.agari,
    fields: table.completedFields,
    hostSeatId: SELF_SEAT_ID,
    pointsToWin: TUTORIAL_POINTS_TO_WIN,
    gameMode: 'normal',
    paused: false,
    disconnectedSeatIds: [],
    idleSeatIds: [],
  };

  return (
    <ScreenTapBoundary>
      <Screen>
        <View style={styles.toolbar}>
          <Text style={styles.toolbarTitle}>{copy.ui.title}</Text>
          <Button onPress={confirmRestart} style={styles.toolbarButton} variant="ghost" testID="tutorial-restart">
            {copy.ui.restart}
          </Button>
          <Button onPress={exit} style={styles.toolbarButton} variant="secondary" testID="tutorial-exit">
            {copy.ui.exit}
          </Button>
        </View>
        <TutorialAnchorProvider>
          <View style={styles.board}>
            <GameBoard
              game={game}
              isHost
              onDeclare={(trump, pairs) => handleAction({ type: 'declare', trump, pairs })}
              onPass={() => handleAction({ type: 'pass' })}
              onSelectNegri={(card) => handleAction({ type: 'negri', card })}
              onPlayCard={(card) => handleAction({ type: 'play', card })}
              onConfirmRoundResults={() => handleAction({ type: 'confirmRound' })}
              onSelectBaseSuit={refuse}
              onReplaceWithCOM={refuse}
              onDeclareOpen={refuse}
              onRevealBrokenHand={refuse}
              onLeave={exit}
            />
            {!finished ? (
              <TutorialCoach
                autoplaying={autoplaying}
                isAction={Boolean(step.expect)}
                labels={{
                  next: copy.ui.next,
                  actionHint: copy.ui.actionHint,
                  minimize: copy.ui.minimize,
                  expand: copy.ui.expand,
                }}
                minimized={minimized}
                onExpand={() => setMinimized(false)}
                onMinimize={() => setMinimized(true)}
                onNext={goNext}
                stepLabel={fillTutorialText(copy.ui.stepCounter, {
                  current: progress.stepIndex + 1,
                  total: TUTORIAL_STEPS.length,
                })}
                target={step.target}
                text={
                  autoplaying
                    ? copy.ui.autoplayHint
                    : copy.steps[step.id as keyof typeof copy.steps]
                }
                title={copy.ui.title}
              />
            ) : null}
          </View>
        </TutorialAnchorProvider>

        {banner ? (
          <View
            accessibilityLiveRegion="assertive"
            accessibilityRole="alert"
            key={banner.key}
            pointerEvents="none"
            style={styles.banner}
            testID="tutorial-banner"
          >
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        ) : null}

        {finished ? (
          <View style={styles.doneOverlay} testID="tutorial-done">
            <View style={styles.donePanel}>
              <Text style={styles.doneTitle}>{copy.ui.doneTitle}</Text>
              <Text style={styles.doneBody}>{copy.ui.doneBody}</Text>
              <Button onPress={() => router.replace('/rooms')} testID="tutorial-play">
                {copy.ui.playCta}
              </Button>
              <View style={styles.doneLinks}>
                <Pressable accessibilityRole="link" onPress={() => router.push('/settings/docs')}>
                  <Text style={styles.doneLink}>{copy.ui.rulesLink}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={restart} testID="tutorial-again">
                  <Text style={styles.doneLink}>{copy.ui.again}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </Screen>
    </ScreenTapBoundary>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.backgroundElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  toolbarTitle: {
    flex: 1,
    color: colors.goldStrong,
    fontSize: 15,
    fontWeight: '700',
  },
  toolbarButton: {
    minHeight: 34,
    paddingHorizontal: 10,
  },
  board: {
    flex: 1,
  },
  banner: {
    position: 'absolute',
    top: 52,
    left: 16,
    right: 16,
    alignItems: 'center',
    padding: 10,
    backgroundColor: colors.danger,
    borderRadius: 10,
  },
  bannerText: {
    color: colors.onDanger,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  doneOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.modalOverlay,
  },
  donePanel: {
    width: '100%',
    maxWidth: 400,
    gap: 14,
    padding: 20,
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 14,
  },
  doneTitle: {
    color: colors.goldStrong,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  doneBody: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  doneLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
  },
  doneLink: {
    color: colors.gold,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
});
