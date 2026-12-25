/* eslint-disable @typescript-eslint/no-require-imports */
import { asSeatId } from "@meitra/contracts/ids";
import type { GameResultSnapshot } from "@meitra/game-client/game-result";
import React from "react";
import { AccessibilityInfo, ScrollView } from 'react-native';
import TestRenderer, { act } from "react-test-renderer";

import { themes } from "@/theme/themed";
import { GameResultExperience } from "../GameResultExperience";
import { flattenStyle } from '@/test-utils/flatten-style';

const { colors } = themes.dark;

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => {
    const ReactModule = require("react") as typeof React;
    const { View } =
      require("react-native") as typeof import("react-native");
    return ReactModule.createElement(View, props, children);
  },
}));
jest.mock("@/components/ui/Button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children: React.ReactNode;
    onPress: () => void;
    testID?: string;
  }) => {
    const ReactModule = require("react") as typeof React;
    const { Pressable: NativePressable } =
      require("react-native") as typeof import("react-native");
    return ReactModule.createElement(
      NativePressable,
      { onPress, testID },
      children,
    );
  },
}));

const result: GameResultSnapshot = {
  token: 1,
  winningTeam: 0,
  viewerRole: "winner",
  teamNames: { 0: "Sun", 1: "Moon" },
  teams: [
    {
      team: 0,
      total: 5,
      members: [
        { seatId: asSeatId("a"), name: "Alice", initial: "A", isCOM: false },
      ],
    },
    {
      team: 1,
      total: 3,
      members: [
        { seatId: asSeatId("b"), name: "Bob", initial: "B", isCOM: false },
      ],
    },
  ],
};

interface RendererHandle {
  root: {
    findByProps: (props: Record<string, unknown>) => {
      props: { onPress: () => void; style?: unknown };
      findAllByType: (type: unknown) => {
        props: { onPress: () => void };
      }[];
    };
    findByType: (type: unknown) => {
      props: Record<string, unknown>;
    };
  };
  toJSON: () => unknown;
  update: (element: React.ReactElement) => void;
  unmount: () => void;
}

const renderedText = (renderer: RendererHandle) =>
  JSON.stringify(renderer.toJSON());

describe("GameResultExperience", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([0, 1] as const)('勝者がチーム%sでも勝利・敗北・観戦に合うチーム名を演出する', async (winningTeam) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const winning = result.teams.find(team => team.team === winningTeam)!;
    const losing = result.teams.find(team => team.team !== winningTeam)!;
    for (const viewerRole of ['winner', 'loser', 'spectator'] as const) {
      const snapshot = { ...result, winningTeam, viewerRole, teams: [winning, losing] as GameResultSnapshot['teams'] };
      const displayedTeam = viewerRole === 'loser' ? losing.team : winning.team;
      const otherTeam = displayedTeam === 0 ? 1 : 0;
      let renderer!: RendererHandle;
      await act(async () => { renderer = TestRenderer.create(<GameResultExperience result={snapshot} onClose={jest.fn()} />) as unknown as RendererHandle; });
      expect(renderedText(renderer)).toContain(result.teamNames![displayedTeam]!);
      expect(renderedText(renderer)).not.toContain(result.teamNames![otherTeam]!);
      await act(async () => renderer.root.findByProps({ accessibilityLabel: 'タップでスキップ' }).props.onPress());
      expect(renderedText(renderer)).toContain('Sun');
      expect(renderedText(renderer)).toContain('Moon');
      await act(async () => renderer.unmount());
    }
  });

  it("skips the reveal on tap and keeps the final result open", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameResultExperience result={result} onClose={jest.fn()} />,
      ) as unknown as RendererHandle;
      await Promise.resolve();
    });
    const skipTarget = renderer.root.findByProps({
      accessibilityLabel: "タップでスキップ",
    });
    await act(async () => skipTarget.props.onPress());
    expect(renderedText(renderer!)).toContain("最終結果");
    expect(renderedText(renderer!)).toContain("Alice");
    await act(async () => renderer!.unmount());
  });

  it("prepares teams without immediately starting a rematch", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const prepare = jest.fn().mockResolvedValue(true);
    const start = jest.fn();
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(<GameResultExperience result={result} onClose={jest.fn()} onRematch={start} onPrepareRematch={prepare} />) as unknown as RendererHandle;
    });
    await act(async () => renderer.root.findByProps({ testID: "prepare-rematch" }).props.onPress());
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  it("shows the static result immediately with reduced motion", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(true);
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameResultExperience result={result} onClose={jest.fn()} />,
      ) as unknown as RendererHandle;
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderedText(renderer!)).toContain("最終結果");
    expect(renderer!.root.findByType(ScrollView).props.accessible).not.toBe(
      true,
    );
    expect(
      flattenStyle(renderer!.root.findByType(ScrollView).props.style),
    ).toMatchObject({ flexGrow: 0 });
    await act(async () => renderer!.unmount());
  });

  it("keeps result actions in the dedicated action bar", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(true);
    const onClose = jest.fn();
    const onRegister = jest.fn();
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameResultExperience
          result={result}
          onClose={onClose}
          onRegister={onRegister}
        />,
      ) as unknown as RendererHandle;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      renderer.root.findByProps({ testID: "result-action-bar" }),
    ).toBeDefined();
    await act(async () =>
      renderer.root.findByProps({ testID: "result-register" }).props.onPress(),
    );
    await act(async () =>
      renderer.root.findByProps({ testID: "result-close" }).props.onPress(),
    );
    expect(onRegister).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => renderer.unmount());
  });

  it("uses an opaque result background after the table is released", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(true);
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameResultExperience
          result={result}
          onClose={jest.fn()}
          showTableBackdrop
        />,
      ) as unknown as RendererHandle;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      flattenStyle(
        renderer.root.findByProps({ testID: "game-result-overlay" }).props
          .style,
      ),
    ).toMatchObject({ backgroundColor: colors.modalOverlay });

    await act(async () => {
      renderer.update(
        <GameResultExperience result={result} onClose={jest.fn()} />,
      );
    });
    expect(
      flattenStyle(
        renderer.root.findByProps({ testID: "game-result-overlay" }).props
          .style,
      ),
    ).toMatchObject({ backgroundColor: colors.background });
    await act(async () => renderer.unmount());
  });
  it("deduplicates rematch taps and shows a retry message on failure", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    let complete!: (success: boolean) => void;
    const onRematch = jest.fn(() => new Promise<boolean>(resolve => { complete = resolve; }));
    let renderer!: RendererHandle;
    await act(async () => {
      renderer = TestRenderer.create(<GameResultExperience result={result} onClose={jest.fn()} onRematch={onRematch} />) as unknown as RendererHandle;
    });
    await act(async () => {
      renderer.root.findByProps({ testID: "result-rematch" }).props.onPress();
      renderer.root.findByProps({ testID: "result-rematch" }).props.onPress();
    });
    expect(onRematch).toHaveBeenCalledTimes(1);
    await act(async () => complete(false));
    expect(renderedText(renderer)).toContain("再戦を開始できませんでした");
    await act(async () => renderer.root.findByProps({ testID: "result-rematch" }).props.onPress());
    expect(onRematch).toHaveBeenCalledTimes(2);
    await act(async () => complete(true));
    await act(async () => renderer.unmount());
  });

});
