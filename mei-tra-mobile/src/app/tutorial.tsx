import {
  TUTORIAL_POINTS_TO_WIN,
  TUTORIAL_RUN_START,
  TUTORIAL_STEPS,
  buildTutorialTable,
  fillTutorialText,
  isTutorialAutoplaying,
  tutorialCoachTarget,
  tutorialAct,
  tutorialAutoplayDelay,
  tutorialAutoplayTick,
  tutorialBack,
  tutorialJump,
  tutorialNext,
  tutorialSeatId,
  type TutorialAction,
  type TutorialRun,
} from '@meitra/game-client/tutorial';
import en from '@meitra/game-client/tutorial/copy/en.json';
import ja from '@meitra/game-client/tutorial/copy/ja.json';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GameBoard } from '@/components/game/GameBoard';
import { TutorialAnchorProvider } from '@/components/tutorial/TutorialAnchors';
import { TutorialCoach } from '@/components/tutorial/TutorialCoach';
import { TutorialSeekBar } from '@/components/tutorial/TutorialSeekBar';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ScreenTapBoundary } from '@/components/ui/ScreenTapBoundary';
import { Text } from '@/components/ui/Text';
import { useLocale } from '@/context/LocaleContext';
import { themedStyles } from '@/theme/themed';
import type { MobileGameSnapshot } from '@/types/game';

const BANNER_MS = 3200;
const SELF_SEAT_ID = tutorialSeatId('you');

export default function TutorialScreen() {
  const styles = useStyles();
  const { locale } = useLocale();
  const router = useRouter();
  const copy = locale === 'ja' ? ja : en;

  const [run, setRun] = useState<TutorialRun>(TUTORIAL_RUN_START);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [minimized, setMinimized] = useState(false);

  const { progress, finished } = run;
  const step = TUTORIAL_STEPS[progress.stepIndex];
  const table = useMemo(() => buildTutorialTable(progress, copy.names), [progress, copy.names]);
  const autoplaying = isTutorialAutoplaying(run);

  const showBanner = useCallback((text: string) => {
    setBanner({ text, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    if (!autoplaying) return;
    const { stepIndex } = progress;
    const timer = setTimeout(
      () => setRun((current) => tutorialAutoplayTick(current, stepIndex)),
      tutorialAutoplayDelay(stepIndex, progress.autoplayed),
    );
    return () => clearTimeout(timer);
  }, [autoplaying, progress]);

  const moveTo = useCallback((next: TutorialRun) => {
    setRun(next);
    setMinimized(false);
  }, []);

  const previous = tutorialBack(run);
  const goBack = useCallback(() => {
    if (!previous) return;
    setBanner(null);
    moveTo(previous);
  }, [moveTo, previous]);

  const jumpTo = useCallback(
    (stepIndex: number) => {
      setBanner(null);
      moveTo(tutorialJump(stepIndex));
    },
    [moveTo],
  );

  const goNext = useCallback(() => {
    const next = tutorialNext(run);
    if (next) moveTo(next);
  }, [moveTo, run]);

  const handleAction = useCallback(
    (action: TutorialAction) => {
      const next = tutorialAct(run, action);
      if (!next) {
        showBanner(copy.ui.wrongAction);
        return;
      }
      setBanner(null);
      moveTo(next);
    },
    [copy.ui.wrongAction, moveTo, run, showBanner],
  );

  const refuse = useCallback(() => showBanner(copy.ui.wrongAction), [copy.ui.wrongAction, showBanner]);

  const restart = useCallback(() => {
    setBanner(null);
    moveTo(TUTORIAL_RUN_START);
  }, [moveTo]);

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

  const stepLabel = fillTutorialText(copy.ui.stepCounter, {
    current: progress.stepIndex + 1,
    total: TUTORIAL_STEPS.length,
  });

  return (
    <ScreenTapBoundary>
      <Screen>
        <View style={styles.toolbar}>
          <Text style={styles.toolbarTitle}>{copy.ui.title}</Text>
          <Button onPress={exit} sound="back" style={styles.toolbarButton} variant="secondary" testID="tutorial-exit">
            {copy.ui.exit}
          </Button>
        </View>
        {!finished ? (
          <TutorialSeekBar
            current={progress.stepIndex}
            hint={copy.ui.seekHint}
            label={copy.ui.seek}
            chapterNames={copy.chapters}
            expand={
              minimized ? { label: copy.ui.expand, onPress: () => setMinimized(false) } : undefined
            }
            onSeek={jumpTo}
            stepLabel={stepLabel}
            total={TUTORIAL_STEPS.length}
          />
        ) : null}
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
              onSelectBaseSuit={(suit) => handleAction({ type: 'baseSuit', suit })}
              onReplaceWithCOM={refuse}
              onDeclareOpen={refuse}
              onRevealBrokenHand={refuse}
              onLeave={exit}
              hideOptionsMenu
            />
            {!finished ? (
              <TutorialCoach
                autoplaying={autoplaying}
                isAction={Boolean(step.expect)}
                labels={{
                  back: copy.ui.back,
                  next: copy.ui.next,
                  actionHint: copy.ui.actionHint,
                  minimize: copy.ui.minimize,
                }}
                minimized={minimized}
                onMinimize={() => setMinimized(true)}
                onNext={goNext}
                onBack={previous ? goBack : undefined}
                stepLabel={stepLabel}
                target={tutorialCoachTarget(run)}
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
              <Button onPress={() => router.replace('/rooms')} sound="forward" testID="tutorial-play">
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

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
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
    color: colors.goldText,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
}));
