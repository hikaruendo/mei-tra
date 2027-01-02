import { render } from '@testing-library/react';
import { TutorialCoach } from '@/components/tutorial/TutorialCoach';
import type { TutorialTarget } from '@meitra/game-client/tutorial';

const TAKEN: TutorialTarget = { kind: 'takenCount' };
const scrollIntoView = jest.fn();

const coach = (target: TutorialTarget, stepLabel: string) => (
  <TutorialCoach
    title="Tutorial"
    text="text"
    stepLabel={stepLabel}
    target={target}
    isAction={false}
    autoplaying={false}
    minimized={false}
    labels={{ back: 'Back', next: 'Next', actionHint: 'Hint', minimize: 'Minimize' }}
    onNext={jest.fn()}
    onMinimize={jest.fn()}
  />
);

const placeTarget = (top: number) => {
  const element = document.createElement('div');
  element.dataset.gameArea = 'taken-count';
  element.getBoundingClientRect = () =>
    ({ left: 10, top, width: 50, height: 40, bottom: top + 40 }) as DOMRect;
  element.scrollIntoView = scrollIntoView;
  document.body.append(element);
  return element;
};

const placeStickyBar = (bottom: number) => {
  const bar = document.createElement('div');
  bar.dataset.gameArea = 'score-bar';
  bar.style.position = 'sticky';
  bar.getBoundingClientRect = () => ({ top: 8, bottom }) as DOMRect;
  document.body.append(bar);
  return bar;
};

const originalResizeObserver = window.ResizeObserver;

beforeAll(() => {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterAll(() => {
  window.ResizeObserver = originalResizeObserver;
});

afterEach(() => {
  document.body.replaceChildren();
  scrollIntoView.mockClear();
});

describe('TutorialCoach', () => {
  it.each([-60, 20, window.innerHeight])('scrolls to a target outside the visible area (top %i)', (top) => {
    placeTarget(top);
    render(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('leaves a visible target where it is', () => {
    placeTarget(200);
    render(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls to a target under the sticky score bar', () => {
    window.scrollBy = jest.fn();
    placeStickyBar(174);
    placeTarget(109);
    render(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(window.scrollBy).toHaveBeenCalledWith({ top: -65, behavior: 'instant' });
  });

  it('does not scroll to a target inside the sticky score bar', () => {
    placeStickyBar(102).append(placeTarget(20));
    render(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls once per step, so the player can scroll away', () => {
    placeTarget(-60);
    const { rerender } = render(coach(TAKEN, '1 / 2'));
    rerender(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    rerender(coach(TAKEN, '2 / 2'));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('scrolls once a target that was missing appears', () => {
    const { rerender } = render(coach(TAKEN, '1 / 2'));
    placeTarget(-60);
    rerender(coach(TAKEN, '1 / 2'));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
