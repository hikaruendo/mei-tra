import { validateCardPlay } from '@meitra/game-client/card-legality';
import { isBlowDeclarationValid } from '@meitra/game-client/blow';
import {
  TUTORIAL_RUN_START,
  TUTORIAL_STEPS,
  autoplayLength,
  buildTutorialTable,
  eventForAction,
  fillTutorialText,
  isExpectedAction,
  isTutorialAutoplaying,
  tutorialAct,
  tutorialAutoplayDelay,
  tutorialAutoplayTick,
  tutorialBack,
  tutorialNext,
  tutorialBubblePosition,
  tutorialSeatId,
  type TutorialEvent,
  type TutorialProgress,
  type TutorialRun,
  tutorialCoachTarget,
  tutorialJump,
  TUTORIAL_CHAPTER_SPANS,
  pointAtHandCard,
} from '@meitra/game-client/tutorial';
import ja from '@meitra/game-client/tutorial/copy/ja.json';
import en from '@meitra/game-client/tutorial/copy/en.json';

const names = ja.names;

/** Every point the player can stop at, in order. */
const allProgress = (): TutorialProgress[] =>
  TUTORIAL_STEPS.flatMap((_, stepIndex) =>
    Array.from({ length: autoplayLength(stepIndex) + 1 }, (_, autoplayed) => ({
      stepIndex,
      autoplayed,
    })),
  );

/** The next event the script applies after a given point. */
const nextEvent = (progress: TutorialProgress): TutorialEvent | null => {
  const step = TUTORIAL_STEPS[progress.stepIndex];
  if (progress.autoplayed < autoplayLength(progress.stepIndex)) {
    return step.autoplay![progress.autoplayed];
  }
  return step.expect ? eventForAction(step.expect) : null;
};

describe('tutorial script', () => {
  it('replays to the end of the round', () => {
    const last = buildTutorialTable(
      { stepIndex: TUTORIAL_STEPS.length - 1, autoplayed: 0 },
      names,
    );

    expect(last.phase).toBe('round-end');
    expect(last.hand).toEqual([]);
    expect(last.players.every((player) => player.handCount === 0)).toBe(true);
    expect(last.completedFields).toHaveLength(10);
    expect(last.settlement).toMatchObject({
      declaredPairs: 7,
      wonFields: 8,
      pointsAwarded: 2.5,
      awardedTeam: 0,
    });
    expect(last.teamScores[0]).toEqual({ play: 2.5, total: 2.5 });
  });

  it('keeps the blow panel closed until the blow is introduced', () => {
    const blowIntro = TUTORIAL_STEPS.findIndex((step) => step.id === 'blowIntro');
    for (let stepIndex = 0; stepIndex < blowIntro; stepIndex += 1) {
      const table = buildTutorialTable({ stepIndex, autoplayed: 0 }, names);
      expect({ stepIndex, phase: table.phase, whoseTurn: table.whoseTurn }).toEqual({
        stepIndex,
        phase: 'deal',
        whoseTurn: null,
      });
    }
    const opened = buildTutorialTable({ stepIndex: blowIntro, autoplayed: 0 }, names);
    expect(opened.phase).toBe('blow');
    expect(opened.whoseTurn).toBe(tutorialSeatId('right'));
  });

  it('explains the card strengths, which depend on the trump, once the blow has decided it', () => {
    const indexOf = (id: string) => TUTORIAL_STEPS.findIndex((step) => step.id === id);
    expect(indexOf('strength')).toBe(indexOf('blowWon') + 1);
    expect(buildTutorialTable({ stepIndex: indexOf('strength'), autoplayed: 0 }, names).trump).toBe('zuppe');
    for (const step of TUTORIAL_STEPS.slice(0, indexOf('blowIntro'))) {
      expect(ja.steps[step.id as keyof typeof ja.steps]).not.toMatch(/キリ|切り札/);
      expect(en.steps[step.id as keyof typeof en.steps]).not.toMatch(/\btrump\b/);
    }
  });

  it('goes back to the previous step with its COM moves played', () => {
    const at = (stepIndex: number, finished = false) => ({
      progress: { stepIndex, autoplayed: 0 },
      finished,
    });
    expect(tutorialBack(at(0))).toBeNull();
    expect(tutorialBack(at(3, true))).toBeNull();
    const withAutoplay = TUTORIAL_STEPS.findIndex((step) => step.autoplay?.length);
    expect(tutorialBack(at(withAutoplay + 1))).toEqual({
      progress: { stepIndex: withAutoplay, autoplayed: autoplayLength(withAutoplay) },
      finished: false,
    });
  });

  it('jumps to any step with its COM moves played, and keeps the index on the script', () => {
    const last = TUTORIAL_STEPS.length - 1;
    expect(tutorialJump(last).progress).toEqual({ stepIndex: last, autoplayed: autoplayLength(last) });
    expect(tutorialJump(last + 5).progress.stepIndex).toBe(last);
    expect(tutorialJump(-1).progress.stepIndex).toBe(0);
    expect(isTutorialAutoplaying(tutorialJump(TUTORIAL_STEPS.length - 7))).toBe(false);
  });

  it('only plays cards the shared legality check allows', () => {
    for (const progress of allProgress()) {
      const event = nextEvent(progress);
      if (event?.type !== 'play') continue;
      const table = buildTutorialTable(progress, names);
      const seatId = tutorialSeatId(event.seat);
      expect(table.whoseTurn).toBe(seatId);
      if (event.seat !== 'you') continue;
      expect(
        validateCardPlay(table.hand, event.card, table.field, table.trump),
      ).toEqual({ isValid: true });
    }
  });

  it('only declares what beats the previous declaration', () => {
    for (const progress of allProgress()) {
      const event = nextEvent(progress);
      const table = buildTutorialTable(progress, names);
      if (event?.type === 'declare') {
        expect(table.whoseTurn).toBe(tutorialSeatId(event.seat));
        expect(
          isBlowDeclarationValid(
            event.trump,
            event.pairs,
            table.highestDeclaration,
          ),
        ).toBe(true);
      }
    }
  });

  it('gives the player the turn at every play and negri step', () => {
    TUTORIAL_STEPS.forEach((step, stepIndex) => {
      if (step.expect?.type !== 'play' && step.expect?.type !== 'negri') return;
      const table = buildTutorialTable(
        { stepIndex, autoplayed: autoplayLength(stepIndex) },
        names,
      );
      expect(table.whoseTurn).toBe(tutorialSeatId('you'));
      expect(table.hand).toContain(step.expect.card);
    });
  });

  it('accepts only the action a step asks for', () => {
    const declareStep = TUTORIAL_STEPS.find((step) => step.id === 'declare');
    expect(
      isExpectedAction(declareStep, { type: 'declare', trump: 'zuppe', pairs: 7 }),
    ).toBe(true);
    expect(
      isExpectedAction(declareStep, { type: 'declare', trump: 'zuppe', pairs: 8 }),
    ).toBe(false);
    expect(isExpectedAction(declareStep, { type: 'pass' })).toBe(false);

    const playStep = TUTORIAL_STEPS.find((step) => step.id === 'playMainJack');
    expect(isExpectedAction(playStep, { type: 'play', card: 'J♠' })).toBe(true);
    expect(isExpectedAction(playStep, { type: 'play', card: 'A♠' })).toBe(false);

    const infoStep = TUTORIAL_STEPS.find((step) => step.id === 'welcome');
    expect(isExpectedAction(infoStep, { type: 'pass' })).toBe(false);
  });

  it('has text for every step in both languages', () => {
    const ids = TUTORIAL_STEPS.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const copy of [ja, en]) {
      expect(Object.keys(copy.steps).sort()).toEqual([...ids].sort());
      expect(Object.keys(copy.ui).sort()).toEqual(Object.keys(ja.ui).sort());
    }
  });

  it('uses one word for four cards taken together: 組 in Japanese, trick in English', () => {
    for (const step of Object.values(ja.steps)) expect(step).not.toMatch(/フィールド|トリック/);
    for (const step of Object.values(en.steps)) expect(step).not.toMatch(/\bfields?\b|\bsets\b/i);
  });

  it('explains the special suit names before a player declares one', () => {
    const ids = TUTORIAL_STEPS.map((step) => step.id);
    expect(ids.indexOf('trumpOrder')).toBeLessThan(ids.indexOf('rightDeclares'));
    expect(ja.steps.trumpOrder).toMatch(/ハートを「ヘル（♥）」、スペードを「ズッペ（♠）」/);
    expect(en.steps.trumpOrder).toMatch(/hearts are called Herz \(♥\), diamonds Daiya \(♦\) and spades Zuppe \(♠\)/);
  });

  it('uses ヘル and ズッペ everywhere outside the step that explains the names', () => {
    const { trumpOrder, ...otherSteps } = ja.steps;
    expect(trumpOrder).toMatch(/ハート.*スペード/);
    expect(JSON.stringify({ ...ja, steps: otherSteps })).not.toMatch(/スペード|ハート/);
  });

  it('shows the suit mark next to every suit name', () => {
    expect(JSON.stringify(ja)).not.toMatch(/ヘル(?!（♥）)|ダイヤ(?!（♦）)|クラブ(?!（♣）)|ズッペ(?!（♠）)/);
    expect(JSON.stringify(en)).not.toMatch(/Herz(?! \(♥\))|Daiya(?! \(♦\))|Zuppe(?! \(♠\))/);
  });

  it('points at the strip of a hand card that the next card leaves showing', () => {
    const at = (left: number) => ({ top: 500, left, width: 80, height: 120 });
    const hand = [at(100), at(125), at(150)];
    expect(pointAtHandCard(hand[1], hand)).toEqual({ ...hand[1], pointerX: 137.5 });
    expect(pointAtHandCard(hand[2], hand)).toEqual({ ...hand[2], pointerX: 190 });
  });

  it('splits every step into named chapters, in order and without gaps', () => {
    expect(TUTORIAL_CHAPTER_SPANS[0].start).toBe(0);
    TUTORIAL_CHAPTER_SPANS.forEach((span, index) => {
      expect(span.end).toBeGreaterThan(span.start);
      expect(span.end).toBe(TUTORIAL_CHAPTER_SPANS[index + 1]?.start ?? TUTORIAL_STEPS.length);
    });
    for (const copy of [ja, en]) {
      expect(Object.keys(copy.chapters).sort()).toEqual(
        TUTORIAL_CHAPTER_SPANS.map((span) => span.id).sort(),
      );
    }
  });

  it('points the coach at the field while cards are played, then at the step target', () => {
    TUTORIAL_STEPS.forEach((step, stepIndex) => {
      if (!step.autoplay?.length) return;
      const playing = { progress: { stepIndex, autoplayed: 0 }, finished: false };
      expect(tutorialCoachTarget(playing)).toEqual({ kind: 'field' });
      const done = { progress: { stepIndex, autoplayed: step.autoplay.length }, finished: false };
      expect(tutorialCoachTarget(done)).toBe(step.target);
    });
  });
});

describe('tutorial coach layout', () => {
  const viewport = { width: 400, height: 800 };
  const bubble = { width: 300, height: 120 };
  const layout = { viewport, bubble, gap: 10, topInset: 60, edge: 10 };

  it('puts the bubble above a target at the bottom of the screen', () => {
    const target = { top: 650, left: 100, width: 200, height: 100 };
    const position = tutorialBubblePosition({ ...layout, target, field: null });
    expect(position.top + bubble.height).toBeLessThanOrEqual(target.top);
  });

  it('moves the bubble beside the target to keep clear of the box to avoid', () => {
    const wide = { ...layout, viewport: { width: 1000, height: 700 }, bubble: { width: 300, height: 150 } };
    const target = { top: 80, left: 350, width: 300, height: 300 };
    const hand = { top: 480, left: 200, width: 600, height: 200 };
    const below = tutorialBubblePosition({ ...wide, target, field: null });
    expect(below.top).toBe(390);
    const beside = tutorialBubblePosition({ ...wide, target, field: null, avoid: hand });
    expect(beside.top + 150).toBeLessThanOrEqual(hand.top);
    expect(beside.left + 300 <= target.left || beside.left >= target.left + target.width).toBe(true);
  });

  it('keeps the bubble next to the target on a wide screen', () => {
    const wide = { ...layout, viewport: { width: 2000, height: 730 } };
    const target = { top: 117, left: 966, width: 70, height: 75 };
    const field = { top: 290, left: 870, width: 270, height: 245 };
    const position = tutorialBubblePosition({ ...wide, target, field });
    expect(position.left).toBeGreaterThanOrEqual(target.left - 10 - bubble.width);
    expect(position.left).toBeLessThanOrEqual(target.left + target.width + 10);
  });

  it('keeps the bubble off a seat when another spot beside the target is free', () => {
    const wide = { ...layout, viewport: { width: 2000, height: 730 } };
    const target = { top: 600, left: 760, width: 400, height: 110 };
    const seat = { top: 620, left: 620, width: 90, height: 100 };
    const position = tutorialBubblePosition({ ...wide, target, field: null, obstacles: [seat] });
    const covers =
      position.left < seat.left + seat.width &&
      position.left + bubble.width > seat.left &&
      position.top < seat.top + seat.height &&
      position.top + bubble.height > seat.top;
    expect(covers).toBe(false);
  });

  it('keeps the bubble under the top inset and inside the screen', () => {
    const target = { top: 0, left: 0, width: 400, height: 790 };
    const position = tutorialBubblePosition({ ...layout, target, field: null });
    expect(position.top).toBeGreaterThanOrEqual(60);
    expect(position.top + bubble.height).toBeLessThanOrEqual(viewport.height - 10);
    expect(position.left).toBeGreaterThanOrEqual(10);
    expect(position.left + bubble.width).toBeLessThanOrEqual(viewport.width - 10);
  });

  it('moves the bubble off the field when the target leaves room on either side', () => {
    const target = { top: 300, left: 150, width: 100, height: 60 };
    const field = { top: 370, left: 0, width: 400, height: 200 };
    const position = tutorialBubblePosition({ ...layout, target, field });
    expect(position.top + bubble.height).toBeLessThanOrEqual(target.top);
  });

  it('centres the bubble when the step points at nothing', () => {
    const position = tutorialBubblePosition({ ...layout, target: null, field: null });
    expect(position).toEqual({ top: 340, left: 50 });
  });

  it('waits longer for a collect than for a play, and less in the long autoplay', () => {
    const fast = TUTORIAL_STEPS.findIndex((step) => (step.autoplay?.length ?? 0) > 5);
    const short = TUTORIAL_STEPS.findIndex(
      (step) => (step.autoplay?.length ?? 0) > 0 && (step.autoplay?.length ?? 0) <= 5,
    );
    expect(tutorialAutoplayDelay(fast, 0)).toBeLessThan(tutorialAutoplayDelay(short, 0));
    const collectAt = TUTORIAL_STEPS[fast].autoplay!.findIndex((event) => event.type === 'collect');
    expect(tutorialAutoplayDelay(fast, collectAt)).toBeGreaterThan(tutorialAutoplayDelay(short, 0));
  });

  it('fills every placeholder in a template', () => {
    expect(fillTutorialText('{a} / {b} / {a}', { a: 1, b: 2 })).toBe('1 / 2 / 1');
  });
});

describe('tutorial run', () => {
  const finishAutoplay = (run: TutorialRun): TutorialRun => {
    let current = run;
    while (isTutorialAutoplaying(current)) {
      current = tutorialAutoplayTick(current, current.progress.stepIndex);
    }
    return current;
  };

  it('reaches the end with Next on info steps and the expected action on the others', () => {
    let run = TUTORIAL_RUN_START;
    for (const step of TUTORIAL_STEPS) {
      run = finishAutoplay(run);
      const next = step.expect ? tutorialAct(run, step.expect) : tutorialNext(run);
      if (!next) break;
      run = next;
    }
    expect(run.finished).toBe(true);
    expect(run.progress.stepIndex).toBe(TUTORIAL_STEPS.length - 1);
  });

  it('refuses an action the step does not ask for, and Next on an action step', () => {
    const actionIndex = TUTORIAL_STEPS.findIndex((step) => step.expect?.type === 'play');
    const run = finishAutoplay({ progress: { stepIndex: actionIndex, autoplayed: 0 }, finished: false });
    expect(tutorialAct(run, { type: 'pass' })).toBeNull();
    expect(tutorialAct(run, { type: 'play', card: 'not-a-card' })).toBeNull();
    expect(tutorialNext(run)).toBeNull();
  });

  it('refuses Next and actions while cards are still being played', () => {
    const stepIndex = TUTORIAL_STEPS.findIndex((step) => (step.autoplay?.length ?? 0) > 0);
    const run: TutorialRun = { progress: { stepIndex, autoplayed: 0 }, finished: false };
    const step = TUTORIAL_STEPS[stepIndex];
    expect(tutorialNext(run)).toBeNull();
    if (step.expect) expect(tutorialAct(run, step.expect)).toBeNull();
  });

  it('ignores an autoplay timer started on a step the player has left', () => {
    const stepIndex = TUTORIAL_STEPS.findIndex((step) => (step.autoplay?.length ?? 0) > 0);
    const run: TutorialRun = { progress: { stepIndex, autoplayed: 0 }, finished: false };
    expect(tutorialAutoplayTick(run, stepIndex - 1)).toBe(run);
    expect(tutorialAutoplayTick(run, stepIndex).progress.autoplayed).toBe(1);
  });

  it('does nothing once the tutorial is finished', () => {
    const run: TutorialRun = {
      progress: { stepIndex: TUTORIAL_STEPS.length - 1, autoplayed: 0 },
      finished: true,
    };
    expect(tutorialNext(run)).toBeNull();
    expect(tutorialAct(run, { type: 'confirmRound' })).toBeNull();
  });
});
