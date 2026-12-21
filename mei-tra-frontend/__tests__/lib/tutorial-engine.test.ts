import { validateCardPlay } from '@meitra/game-client/card-legality';
import { isBlowDeclarationValid } from '@meitra/game-client/blow';
import {
  TUTORIAL_STEPS,
  autoplayLength,
  buildTutorialTable,
  eventForAction,
  isExpectedAction,
  previousTutorialProgress,
  tutorialSeatId,
  type TutorialEvent,
  type TutorialProgress,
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
      wonFields: 9,
      pointsAwarded: 3,
      awardedTeam: 0,
    });
    expect(last.teamScores[0]).toEqual({ play: 3, total: 3 });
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

  it('goes back to the previous step with its COM moves played', () => {
    expect(previousTutorialProgress({ stepIndex: 0, autoplayed: 0 })).toBeNull();
    const withAutoplay = TUTORIAL_STEPS.findIndex((step) => step.autoplay?.length);
    expect(
      previousTutorialProgress({ stepIndex: withAutoplay + 1, autoplayed: 0 }),
    ).toEqual({ stepIndex: withAutoplay, autoplayed: autoplayLength(withAutoplay) });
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
});
