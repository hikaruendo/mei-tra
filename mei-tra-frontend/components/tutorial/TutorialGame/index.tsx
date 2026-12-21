'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import {
  TUTORIAL_POINTS_TO_WIN,
  TUTORIAL_START,
  TUTORIAL_STEPS,
  autoplayLength,
  buildTutorialTable,
  isAutoplayDone,
  isExpectedAction,
  previousTutorialProgress,
  tutorialSeatId,
  type TutorialAction,
  type TutorialProgress,
} from '@meitra/game-client/tutorial';
import ja from '@meitra/game-client/tutorial/copy/ja.json';
import en from '@meitra/game-client/tutorial/copy/en.json';
import { GameTable } from '@/components/game/GameTable';
import { ConfirmModal } from '@/components/shared/ConfirmModal';
import { Link, useRouter } from '@/i18n/routing';
import type { GameActions, TeamScores, TrumpType } from '@/types/game.types';
import { TutorialCoach } from '../TutorialCoach';
import styles from './index.module.scss';

const BANNER_MS = 3200;
const PLAY_DELAY_MS = 650;
const FAST_PLAY_DELAY_MS = 380;
const COLLECT_DELAY_MS = 900;
const FAST_AUTOPLAY_MIN_EVENTS = 5;

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

export function TutorialGame() {
  const locale = useLocale();
  const router = useRouter();
  const copy = locale === 'ja' ? ja : en;

  const [progress, setProgress] = useState<TutorialProgress>(TUTORIAL_START);
  const [selectedTrump, setSelectedTrump] = useState<TrumpType | null>(null);
  const [numberOfPairs, setNumberOfPairs] = useState(0);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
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
    const event = step.autoplay?.[progress.autoplayed];
    const isFast = autoplayLength(progress.stepIndex) > FAST_AUTOPLAY_MIN_EVENTS;
    const delay =
      event?.type === 'collect'
        ? COLLECT_DELAY_MS
        : isFast
          ? FAST_PLAY_DELAY_MS
          : PLAY_DELAY_MS;
    const timer = setTimeout(() => {
      setProgress((current) =>
        current.stepIndex === progress.stepIndex
          ? { ...current, autoplayed: current.autoplayed + 1 }
          : current,
      );
    }, delay);
    return () => clearTimeout(timer);
  }, [autoplaying, finished, progress, step]);

  const moveTo = useCallback((next: TutorialProgress) => {
    setProgress(next);
    setSelectedTrump(null);
    setNumberOfPairs(0);
    setMinimized(false);
  }, []);

  const goToStep = useCallback(
    (stepIndex: number) => moveTo({ stepIndex, autoplayed: 0 }),
    [moveTo],
  );

  const previous = previousTutorialProgress(progress);
  const goBack = useCallback(() => {
    if (!previous) return;
    setBanner(null);
    moveTo(previous);
  }, [moveTo, previous]);

  const goNext = useCallback(() => {
    if (step.expect || autoplaying) return;
    if (progress.stepIndex < TUTORIAL_STEPS.length - 1) {
      goToStep(progress.stepIndex + 1);
    }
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

  const restart = useCallback(() => {
    setConfirmRestart(false);
    setFinished(false);
    setBanner(null);
    goToStep(0);
  }, [goToStep]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || finished || confirmRestart) return;
      const element = event.target as HTMLElement | null;
      if (element?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      event.preventDefault();
      if (step.expect) {
        showBanner(copy.ui.needAction);
      } else {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmRestart, copy.ui.needAction, finished, goNext, showBanner, step.expect]);

  const gameActions: GameActions = useMemo(() => {
    const refuse = () => showBanner(copy.ui.wrongAction);
    return {
      declareBlow: () => {
        if (!selectedTrump) return refuse();
        handleAction({ type: 'declare', trump: selectedTrump, pairs: numberOfPairs });
      },
      passBlow: () => handleAction({ type: 'pass' }),
      selectNegri: (card) => handleAction({ type: 'negri', card }),
      playCard: (card) => handleAction({ type: 'play', card }),
      confirmRoundResults: () => handleAction({ type: 'confirmRound' }),
      reportChombo: refuse,
      declareOpen: refuse,
      selectBaseSuit: refuse,
      revealBrokenHand: refuse,
    };
  }, [copy.ui.wrongAction, handleAction, numberOfPairs, selectedTrump, showBanner]);

  const teamScores: TeamScores = {
    0: { deal: 0, blow: 0, ...table.teamScores[0] },
    1: { deal: 0, blow: 0, ...table.teamScores[1] },
  };
  const selfSeatId = tutorialSeatId('you');
  const stepLabel = fill(copy.ui.stepCounter, {
    current: progress.stepIndex + 1,
    total: TUTORIAL_STEPS.length,
  });
  const stepText = copy.steps[step.id as keyof typeof copy.steps];

  const infoActions = (
    <div className={styles.tutorialActions}>
      <button
        type="button"
        className={styles.tutorialButton}
        onClick={() => setConfirmRestart(true)}
      >
        {copy.ui.restart}
      </button>
      <Link href="/" className={styles.tutorialButton}>
        {copy.ui.exit}
      </Link>
    </div>
  );

  return (
    <div className={styles.tutorial}>
      <GameTable
        whoseTurn={table.whoseTurn}
        gamePhase={table.phase}
        currentTrump={table.trump}
        currentField={table.field}
        players={table.players}
        negriCard={table.negriCard}
        negriSeatId={table.negriCard ? selfSeatId : null}
        completedFields={table.completedFields}
        revealedAgari={table.agari}
        gameActions={gameActions}
        blowDeclarations={table.declarations}
        blowActionHistory={table.blowActions}
        currentHighestDeclaration={table.highestDeclaration}
        selectedTrump={selectedTrump}
        setSelectedTrump={setSelectedTrump}
        numberOfPairs={numberOfPairs}
        setNumberOfPairs={setNumberOfPairs}
        teamScores={teamScores}
        roundSettlement={table.settlement}
        currentSeatId={selfSeatId}
        currentRoomId={null}
        isHost
        pointsToWin={TUTORIAL_POINTS_TO_WIN}
        gameMode="normal"
        ownHand={table.hand}
        infoActions={infoActions}
      />

      {!finished && (
        <TutorialCoach
          title={copy.ui.title}
          text={autoplaying ? copy.ui.autoplayHint : stepText}
          stepLabel={stepLabel}
          target={step.target}
          isAction={Boolean(step.expect)}
          autoplaying={autoplaying}
          minimized={minimized}
          labels={{
            back: copy.ui.back,
            next: copy.ui.next,
            actionHint: copy.ui.actionHint,
            minimize: copy.ui.minimize,
            expand: copy.ui.expand,
          }}
          onNext={goNext}
          onBack={previous ? goBack : undefined}
          onMinimize={() => setMinimized(true)}
          onExpand={() => setMinimized(false)}
        />
      )}

      {banner && (
        <div key={banner.key} className={styles.banner} role="alert">
          {banner.text}
        </div>
      )}

      {finished && (
        <div className={styles.doneOverlay}>
          <section className={styles.donePanel} aria-labelledby="tutorial-done-title">
            <h2 id="tutorial-done-title" className={styles.doneTitle}>
              {copy.ui.doneTitle}
            </h2>
            <p className={styles.doneBody}>{copy.ui.doneBody}</p>
            <button
              type="button"
              className={styles.doneCta}
              onClick={() => router.push('/rooms')}
            >
              {copy.ui.playCta}
            </button>
            <div className={styles.doneLinks}>
              <Link href="/docs" className={styles.doneLink}>
                {copy.ui.rulesLink}
              </Link>
              <button type="button" className={styles.doneLink} onClick={restart}>
                {copy.ui.again}
              </button>
            </div>
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmRestart}
        title={copy.ui.restartConfirmTitle}
        message={copy.ui.restartConfirmMessage}
        confirmText={copy.ui.restartConfirm}
        cancelText={copy.ui.cancel}
        onConfirm={restart}
        onCancel={() => setConfirmRestart(false)}
      />
    </div>
  );
}
