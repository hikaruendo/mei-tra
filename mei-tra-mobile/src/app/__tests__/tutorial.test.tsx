import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { TUTORIAL_STEPS, tutorialSeatId } from '@meitra/game-client/tutorial';
import en from '@meitra/game-client/tutorial/copy/en.json';

import TutorialScreen from '../tutorial';

type BoardProps = Record<string, (...args: unknown[]) => void> & {
  game: {
    gamePhase: string;
    currentTurnSeatId: string | null;
    ownHand: string[];
    currentField: { baseCard: string } | null;
  };
};
type CoachProps = {
  onNext: () => void;
  onBack?: () => void;
  text: string;
  stepLabel: string;
  autoplaying: boolean;
};

let board: BoardProps;
let coach: CoachProps | null;

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/context/LocaleContext', () => ({ useLocale: () => ({ locale: 'en' }) }));
jest.mock('@/components/game/GameBoard', () => ({
  GameBoard: (props: BoardProps) => {
    board = props;
    return null;
  },
}));
jest.mock('@/components/tutorial/TutorialCoach', () => ({
  TutorialCoach: (props: CoachProps) => {
    coach = props;
    return null;
  },
}));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenTapBoundary', () => ({
  ScreenTapBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/ui/Button', () => ({ Button: ({ children }: { children: React.ReactNode }) => {
  const { Text } = jest.requireActual('react-native');
  return <Text>{children}</Text>;
} }));

const texts = (renderer: TestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map((node) => node.props.children);

const render = async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<TutorialScreen />);
  });
  return renderer;
};

describe('TutorialScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    coach = null;
  });
  afterEach(() => jest.useRealTimers());

  it('refuses an action the step does not ask for and stays on the step', async () => {
    const renderer = await render();
    await act(async () => board.onPass());
    expect(texts(renderer)).toContain(en.ui.wrongAction);
    expect(coach?.stepLabel).toBe(`1 / ${TUTORIAL_STEPS.length}`);
  });

  it('hides the board options menu, since the toolbar already has an exit', async () => {
    const renderer = await render();
    expect(board.hideOptionsMenu).toBe(true);
    expect(texts(renderer)).toContain(en.ui.exit);
  });

  it('goes back one step, and offers no Back on the first step', async () => {
    await render();
    expect(coach?.onBack).toBeUndefined();
    await act(async () => coach?.onNext());
    await act(async () => coach?.onNext());
    expect(coach?.stepLabel).toBe(`3 / ${TUTORIAL_STEPS.length}`);
    await act(async () => coach?.onBack?.());
    expect(coach?.stepLabel).toBe(`2 / ${TUTORIAL_STEPS.length}`);
  });

  it('plays through every step with the expected actions and shows the end', async () => {
    const renderer = await render();
    for (const step of TUTORIAL_STEPS) {
      while (coach?.autoplaying) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
      const expect_ = step.expect;
      await act(async () => {
        if (!expect_) coach?.onNext();
        else if (expect_.type === 'declare') board.onDeclare(expect_.trump, expect_.pairs);
        else if (expect_.type === 'negri') board.onSelectNegri(expect_.card);
        else if (expect_.type === 'play') {
          expect(board.game.currentTurnSeatId).toBe(tutorialSeatId('you'));
          expect(board.game.ownHand).toContain(expect_.card);
          board.onPlayCard(expect_.card);
        } else if (expect_.type === 'baseSuit') {
          expect(board.game.currentField?.baseCard).toBe('JOKER');
          board.onSelectBaseSuit(expect_.suit);
        } else if (expect_.type === 'confirmRound') board.onConfirmRoundResults();
        else board.onPass();
      });
    }
    expect(texts(renderer)).toContain(en.ui.doneTitle);
    expect(texts(renderer)).not.toContain(en.ui.wrongAction);
  });
});
