'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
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
  tutorialNext,
  tutorialSeatId,
  type TutorialAction,
  type TutorialRun,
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

export function TutorialGame() {
  const locale = useLocale();
  const router = useRouter();
  const copy = locale === 'ja' ? ja : en;

  const [run, setRun] = useState<TutorialRun>(TUTORIAL_RUN_START);
  const [selectedTrump, setSelectedTrump] = useState<TrumpType | null>(null);
  const [numberOfPairs, setNumberOfPairs] = useState(0);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);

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
    setSelectedTrump(null);
    setNumberOfPairs(0);
    setMinimized(false);
  }, []);

  const previous = tutorialBack(run);
  const goBack = useCallback(() => {
    if (!previous) return;
    setBanner(null);
    moveTo(previous);
  }, [moveTo, previous]);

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

  const restart = useCallback(() => {
    setConfirmRestart(false);
    setBanner(null);
    moveTo(TUTORIAL_RUN_START);
  }, [moveTo]);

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
      selectBaseSuit: (suit) => handleAction({ type: 'baseSuit', suit }),
      revealBrokenHand: refuse,
    };
  }, [copy.ui.wrongAction, handleAction, numberOfPairs, selectedTrump, showBanner]);

  const teamScores: TeamScores = {
    0: { deal: 0, blow: 0, ...table.teamScores[0] },
    1: { deal: 0, blow: 0, ...table.teamScores[1] },
  };
  const selfSeatId = tutorialSeatId('you');
  const stepLabel = fillTutorialText(copy.ui.stepCounter, {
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
          target={tutorialCoachTarget(run)}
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
