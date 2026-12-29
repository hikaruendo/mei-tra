import React from 'react';
import type { TextStyle, ViewStyle } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { ScoreBoard } from '../ScoreBoard';
import { flattenStyle } from '@/test-utils/flatten-style';

interface RendererHandle {
  root: {
    findAllByProps: (props: Record<string, unknown>) => {
      props: Record<string, unknown>;
    }[];
    findByProps: (props: Record<string, unknown>) => {
      props: Record<string, unknown>;
    };
  };
}

describe('ScoreBoard', () => {
  it('shows canonical team scores around one shared winning target', () => {
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <ScoreBoard
          pointsToWin={5}
          scores={{
            0: { play: 0, total: 3 },
            1: { play: 0, total: 0 },
          }}
          teamNames={{ 0: '赤組', 1: '黒組' }}
        />,
      ) as unknown as RendererHandle;
    });

    expect(
      renderer.root.findByProps({ testID: 'scoreboard-score-0' }).props
        .children,
    ).toBe(3);
    expect(
      renderer.root.findByProps({ testID: 'scoreboard-score-1' }).props
        .children,
    ).toBe(0);
    expect(
      renderer.root.findByProps({ testID: 'scoreboard-target' }),
    ).toBeDefined();
    expect(
      renderer.root.findByProps({ testID: 'scoreboard-target-text' }).props
        .children,
    ).toBe('5点先取');
    expect(renderer.root.findAllByProps({ children: '3/5' })).toHaveLength(0);
  });

  it.each([
    [3.5, null],
    [4, 'あと1点'],
    [4.5, 'あと0.5点'],
    [5, null],
  ])('shows a team at %s of 5 points as %s', (total, status) => {
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <ScoreBoard
          pointsToWin={5}
          scores={{
            0: { play: 0, total },
            1: { play: 0, total: 0 },
          }}
        />,
      ) as unknown as RendererHandle;
    });

    const shown = renderer.root.findAllByProps({ testID: 'scoreboard-status-0' });
    expect(shown[0]?.props.children ?? null).toBe(status);
  });

  it('keeps long team names to one line', () => {
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <ScoreBoard
          pointsToWin={5}
          scores={{
            0: { play: 0, total: 0 },
            1: { play: 0, total: 0 },
          }}
          teamNames={{ 0: 'とても長い赤チーム名', 1: 'とても長い黒チーム名' }}
        />,
      ) as unknown as RendererHandle;
    });

    expect(
      renderer.root.findByProps({ children: 'とても長い赤チーム名' }).props
        .numberOfLines,
    ).toBe(1);
    expect(
      renderer.root.findByProps({ children: 'とても長い黒チーム名' }).props
        .numberOfLines,
    ).toBe(1);
  });

  it('opens the full names from the score when the room has named its teams', () => {
    const render = (teamNames?: Record<0 | 1, string>) => {
      let renderer!: RendererHandle;
      act(() => {
        renderer = TestRenderer.create(
          <ScoreBoard
            pointsToWin={5}
            scores={{ 0: { play: 0, total: 0 }, 1: { play: 0, total: 0 } }}
            teamNames={teamNames}
          />,
        ) as unknown as RendererHandle;
      });
      return renderer;
    };
    const press = (renderer: RendererHandle) =>
      act(() => (renderer.root.findByProps({ testID: 'scoreboard' }).props.onPress as () => void)());

    const named = render({ 0: 'とても長い赤チーム名', 1: 'とても長い黒チーム名' });
    expect(named.root.findAllByProps({ testID: 'scoreboard-names' })).toHaveLength(0);
    press(named);
    expect(named.root.findByProps({ testID: 'scoreboard-full-name-1' }).props.children).toBe('とても長い黒チーム名');
    press(named);
    expect(named.root.findAllByProps({ testID: 'scoreboard-names' })).toHaveLength(0);

    expect(render().root.findByProps({ testID: 'scoreboard' }).props.onPress).toBeUndefined();
  });

  it('uses a compact header layout without fixing its height', () => {
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <ScoreBoard
          pointsToWin={5}
          scores={{
            0: { play: 0, total: 3 },
            1: { play: 0, total: 0 },
          }}
        />,
      ) as unknown as RendererHandle;
    });

    const scoreboardStyle = flattenStyle(
      renderer.root.findByProps({ testID: 'scoreboard' }).props.style,
    ) as ViewStyle;
    const scoreStyle = flattenStyle(
      renderer.root.findByProps({ testID: 'scoreboard-score-0' }).props.style,
    ) as TextStyle;

    expect(scoreboardStyle).toMatchObject({ paddingVertical: 2 });
    expect(scoreboardStyle.height).toBeUndefined();
    expect(scoreStyle).toMatchObject({
      fontSize: 19,
      lineHeight: 24,
    });
  });
});
