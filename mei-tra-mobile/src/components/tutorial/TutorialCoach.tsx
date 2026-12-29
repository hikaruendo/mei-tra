import {
  tutorialBubblePosition,
  tutorialSeatId,
  unionRect,
  pointAtHandCard,
  TUTORIAL_SEATS,
  type TutorialRect,
  type TutorialTarget,
} from '@meitra/game-client/tutorial';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { SuitMarks } from '@/components/game/SuitMarks';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';
import {
  useTutorialAnchors,
  type TutorialAnchorNode,
  type TutorialAnchors,
} from './TutorialAnchors';

interface TutorialCoachProps {
  title: string;
  text: string;
  stepLabel: string;
  target?: TutorialTarget;
  isAction: boolean;
  autoplaying: boolean;
  minimized: boolean;
  labels: {
    back: string;
    next: string;
    actionHint: string;
    minimize: string;
  };
  onNext: () => void;
  /** Absent on the first step. */
  onBack?: () => void;
  onMinimize: () => void;
}

const BUBBLE_GAP = 10;
/** Leaves room for the pointer drawn above a card. */
const POINTER_GAP = 34;
const EDGE = 10;
const TOP_INSET = 8;
const BUBBLE_MAX_WIDTH = 340;
const MEASURE_INTERVAL_MS = 200;
const FIELD_TARGET: TutorialTarget = { kind: 'field' };
const HAND_TARGET: TutorialTarget = { kind: 'hand' };
const SEAT_TARGETS: TutorialTarget[] = TUTORIAL_SEATS.map((seat) => ({ kind: 'seat', seat }));

const anchorIds = (target: TutorialTarget, anchors: TutorialAnchors): string[] => {
  switch (target.kind) {
    case 'hand':
      return [...anchors.keys()].filter((id) => id.startsWith('card:'));
    case 'card':
      return [`card:${target.card}`];
    case 'seat':
      return [`seat:${tutorialSeatId(target.seat)}`];
    default:
      return [target.kind];
  }
};

const measureNode = (node: TutorialAnchorNode) =>
  new Promise<TutorialRect | null>((resolve) => {
    node.measureInWindow((x, y, width, height) =>
      resolve(width > 0 && height > 0 ? { left: x, top: y, width, height } : null),
    );
  });

/** The box around every view the target names, in window coordinates. */
async function measureTarget(
  target: TutorialTarget | undefined,
  anchors: TutorialAnchors | null,
): Promise<TutorialRect | null> {
  if (!target || !anchors) return null;
  const measureAll = async (named: TutorialTarget) => {
    const nodes = anchorIds(named, anchors)
      .map((id) => anchors.get(id))
      .filter((node): node is TutorialAnchorNode => Boolean(node));
    const rects = await Promise.all(nodes.map(measureNode));
    return rects.filter((rect): rect is TutorialRect => rect !== null);
  };
  const rect = unionRect(await measureAll(target));
  return rect && target.kind === 'card'
    ? pointAtHandCard(rect, await measureAll(HAND_TARGET))
    : rect;
}

const sameRect = (a: TutorialRect | null, b: TutorialRect | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height) &&
    Math.round(a.pointerX ?? 0) === Math.round(b.pointerX ?? 0));

// Cards move and panels open after the step changes, so the target is measured
// again on a short interval instead of once. Rects are relative to `layer`.
// Returns `undefined` until the target has been measured once for the current
// step, so a new step never draws the bubble against a box from the previous
// one: the target changes with the step, and the field can vanish while its
// target stays the same.
function useLayerRect(
  target: TutorialTarget | undefined,
  layer: React.RefObject<ViewInstance | null>,
  step: string,
): TutorialRect | null | undefined {
  const anchors = useTutorialAnchors();
  const [measured, setMeasured] = useState<{
    target: TutorialTarget | undefined;
    step: string;
    rect: TutorialRect | null;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const update = async () => {
      const node = layer.current;
      if (!node) return;
      const [origin, found] = await Promise.all([
        measureNode(node),
        measureTarget(target, anchors),
      ]);
      if (cancelled) return;
      const next =
        origin && found
          ? {
              ...found,
              top: found.top - origin.top,
              left: found.left - origin.left,
              pointerX: found.pointerX === undefined ? undefined : found.pointerX - origin.left,
            }
          : null;
      setMeasured((current) =>
        current !== null &&
        current.target === target &&
        current.step === step &&
        sameRect(current.rect, next)
          ? current
          : { target, step, rect: next },
      );
    };
    void update();
    const timer = setInterval(() => void update(), MEASURE_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [anchors, layer, step, target]);
  return measured !== null && measured.target === target && measured.step === step
    ? measured.rect
    : undefined;
}

/**
 * Returns the value from when `pin` turned on, and follows `value` again once it
 * turns off. A new `key` takes the current value.
 */
function usePinned<T>(pin: boolean, value: T, key: unknown): T {
  const [held, setHeld] = useState<{ value: T; key: unknown } | null>(null);
  if (!pin) {
    if (held) setHeld(null);
    return value;
  }
  if (!held || held.key !== key) {
    setHeld({ value, key });
    return value;
  }
  return held.value;
}

export function TutorialCoach({
  title,
  text,
  stepLabel,
  target,
  isAction,
  autoplaying,
  minimized,
  labels,
  onNext,
  onBack,
  onMinimize,
}: TutorialCoachProps) {
  const styles = useStyles();
  const layerRef = useRef<ViewInstance>(null);
  const targetRect = useLayerRect(target, layerRef, stepLabel);
  const measuredField = useLayerRect(FIELD_TARGET, layerRef, stepLabel);
  const measuredHand = useLayerRect(HAND_TARGET, layerRef, stepLabel);
  const seats = [
    useLayerRect(SEAT_TARGETS[0], layerRef, stepLabel),
    useLayerRect(SEAT_TARGETS[1], layerRef, stepLabel),
    useLayerRect(SEAT_TARGETS[2], layerRef, stepLabel),
    useLayerRect(SEAT_TARGETS[3], layerRef, stepLabel),
  ].filter((seat): seat is TutorialRect => Boolean(seat));
  const measuring =
    targetRect === undefined || measuredField === undefined || measuredHand === undefined;
  const rect = targetRect ?? null;
  const fieldRect = measuredField ?? null;
  const handRect = measuredHand ?? null;
  const [layer, setLayer] = useState({ width: 0, height: 0 });
  const [bubbleHeight, setBubbleHeight] = useState(0);

  const pointsAtCard = Boolean(rect && isAction && target?.kind === 'card');
  const bubbleWidth = Math.min(BUBBLE_MAX_WIDTH, layer.width - EDGE * 2);
  // Cards land on the field while the table plays, so the bubble stays where it
  // started instead of following the field as it grows.
  const bubblePosition = usePinned(
    autoplaying && !measuring,
    tutorialBubblePosition({
      target: rect,
      field: target?.kind === 'field' ? null : fieldRect,
      avoid: autoplaying ? handRect : null,
      obstacles: seats,
      viewport: layer,
      bubble: { width: bubbleWidth, height: bubbleHeight },
      gap: pointsAtCard ? POINTER_GAP : BUBBLE_GAP,
      topInset: TOP_INSET,
      edge: EDGE,
    }),
    `${stepLabel}:${bubbleHeight}:${layer.width}x${layer.height}`,
  );

  return (
    <View
      collapsable={false}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setLayer({ width, height });
      }}
      pointerEvents="box-none"
      ref={layerRef}
      style={[StyleSheet.absoluteFill, styles.layer]}
      testID="tutorial-coach"
    >
      {rect ? (
        <View
          pointerEvents="none"
          style={[
            styles.outline,
            isAction && styles.actionOutline,
            {
              top: rect.top - 4,
              left: rect.left - 4,
              width: rect.width + 8,
              height: rect.height + 8,
            },
          ]}
        />
      ) : null}
      {rect && pointsAtCard ? (
        <Text
          pointerEvents="none"
          style={[
            styles.pointer,
            { top: rect.top - 28, left: (rect.pointerX ?? rect.left + rect.width / 2) - 9 },
          ]}
        >
          ▼
        </Text>
      ) : null}

      {!minimized && layer.width > 0 ? (
        <View
          accessibilityLabel={title}
          accessibilityLiveRegion="polite"
          onLayout={(event) => setBubbleHeight(event.nativeEvent.layout.height)}
          style={[
            styles.bubble,
            isAction && styles.actionBubble,
            {
              width: bubbleWidth,
              top: bubblePosition.top,
              left: bubblePosition.left,
            },
            measuring && styles.measuring,
          ]}
          testID="tutorial-bubble"
        >
          <View style={styles.header}>
            <Text style={styles.badge}>♠</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.stepLabel}>{stepLabel}</Text>
            <Pressable
              accessibilityLabel={labels.minimize}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onMinimize}
              style={styles.minimizeButton}
              testID="tutorial-minimize"
            >
              <Text style={styles.minimizeText}>–</Text>
            </Pressable>
          </View>
          <Text style={styles.text}>
            <SuitMarks>{text}</SuitMarks>
          </Text>
          {onBack || !autoplaying ? (
            <View style={styles.footer}>
              {onBack ? (
                <Button
                  onPress={onBack}
                  sound="back"
                  variant="secondary"
                  style={styles.backButton}
                  testID="tutorial-back"
                >
                  {labels.back}
                </Button>
              ) : null}
              {autoplaying ? null : isAction ? (
                <Text style={styles.hint}>{labels.actionHint}</Text>
              ) : (
                <Button onPress={onNext} sound="forward" style={styles.nextButton} testID="tutorial-next">
                  {labels.next}
                </Button>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  // iOS flattens GameBoard's layout-only views, so the hand cards' zIndex
  // (up to 80 in HandFan) competes with this layer directly.
  layer: {
    zIndex: 100,
  },
  measuring: {
    opacity: 0,
  },
  outline: {
    position: 'absolute',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.text,
    borderRadius: 10,
  },
  actionOutline: {
    borderWidth: 3,
    borderColor: colors.gold,
  },
  pointer: {
    position: 'absolute',
    color: colors.goldText,
    fontSize: 18,
    fontWeight: '800',
  },
  bubble: {
    position: 'absolute',
    gap: 8,
    padding: 12,
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  actionBubble: {
    borderColor: colors.gold,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    width: 22,
    height: 22,
    overflow: 'hidden',
    borderRadius: 11,
    color: colors.onAccent,
    backgroundColor: colors.gold,
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'center',
  },
  title: {
    flex: 1,
    color: colors.goldStrong,
    fontSize: 14,
    fontWeight: '700',
  },
  stepLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  minimizeButton: {
    paddingHorizontal: 6,
  },
  minimizeText: {
    color: colors.textMuted,
    fontSize: 18,
    fontWeight: '700',
  },
  text: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
  },
  hint: {
    flexShrink: 1,
    color: colors.goldText,
    fontSize: 12,
    textAlign: 'right',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  backButton: {
    marginRight: 'auto',
  },
  nextButton: {
    minWidth: 96,
  },
}));
