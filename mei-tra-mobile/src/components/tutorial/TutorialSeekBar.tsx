import { TUTORIAL_CHAPTER_SPANS, type TutorialChapterId } from '@meitra/game-client/tutorial';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { Text } from '@/components/ui/Text';
import { themedStyles } from '@/theme/themed';

interface TutorialSeekBarProps {
  /** Zero-based index of the open step. */
  current: number;
  total: number;
  chapterNames: Record<TutorialChapterId, string>;
  label: string;
  /** Tells the player the bar can be dragged. */
  hint: string;
  stepLabel: string;
  onSeek: (stepIndex: number) => void;
  /** While the guide is minimized, the bar shows the button that opens it again. */
  expand?: { label: string; onPress: () => void };
}

const KNOB = 28;
const SEGMENT = 6;

export function TutorialSeekBar({
  current,
  total,
  chapterNames,
  label,
  hint,
  stepLabel,
  onSeek,
  expand,
}: TutorialSeekBarProps) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const last = useRef(current);
  last.current = current;
  const maxIndex = Math.max(total - 1, 1);

  const seekAt = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const ratio = event.nativeEvent.locationX / width;
    const index = Math.min(Math.max(Math.floor(ratio * total), 0), maxIndex);
    if (index === last.current) return;
    last.current = index;
    onSeek(index);
  };

  return (
    <View style={styles.row}>
      {expand ? (
        <Pressable
          accessibilityLabel={expand.label}
          accessibilityRole="button"
          hitSlop={6}
          onPress={expand.onPress}
          style={styles.expandButton}
          testID="tutorial-expand"
        >
          <Text style={styles.expandText}>♠</Text>
        </Pressable>
      ) : null}
      <View
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityLabel={label}
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 1, max: total, now: current + 1, text: stepLabel }}
        onAccessibilityAction={(event) => {
          const next = current + (event.nativeEvent.actionName === 'increment' ? 1 : -1);
          if (next >= 0 && next < total) onSeek(next);
        }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={seekAt}
        onResponderMove={seekAt}
        onResponderRelease={seekAt}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={styles.track}
        testID="tutorial-seek"
      >
        <View pointerEvents="none" style={styles.chapters}>
          {TUTORIAL_CHAPTER_SPANS.map(({ id, start, end }) => {
            const filled = Math.min(Math.max((current + 1 - start) / (end - start), 0), 1);
            const active = current >= start && current < end;
            return (
              <View key={id} style={[styles.chapter, { flexGrow: end - start }]}>
                <View style={styles.segment}>
                  <View style={[styles.segmentFill, { width: `${filled * 100}%` }]} />
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.chapterName,
                    filled === 1 && !active && styles.doneChapterName,
                    active && styles.activeChapterName,
                  ]}
                >
                  {chapterNames[id]}
                </Text>
              </View>
            );
          })}
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              left: Math.min(
                Math.max(((current + 0.5) / total) * width - KNOB / 2, 0),
                Math.max(width - KNOB, 0),
              ),
            },
          ]}
        >
          <Text style={styles.knobText}>{current + 1}</Text>
        </View>
      </View>
      <View style={styles.hint}>
        <Text style={styles.hintArrows}>⟷</Text>
        <Text style={styles.hintText}>{hint}</Text>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  // A framed control, so the bar reads as something to grab rather than as
  // part of the toolbar around it.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 8,
    marginVertical: 4,
    paddingHorizontal: 14,
    paddingTop: 3,
    paddingBottom: 6,
    backgroundColor: colors.panelStrong,
    borderColor: colors.gold,
    borderWidth: 1,
    borderRadius: 999,
  },
  expandButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.gold,
  },
  expandText: {
    color: colors.onAccent,
    fontSize: 16,
  },
  track: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  chapters: {
    flexDirection: 'row',
    gap: 3,
  },
  chapter: {
    flexBasis: 0,
    minWidth: 0,
  },
  segment: {
    height: SEGMENT,
    marginTop: (KNOB - SEGMENT) / 2,
    overflow: 'hidden',
    backgroundColor: colors.border,
    borderRadius: SEGMENT / 2,
  },
  segmentFill: {
    height: '100%',
    backgroundColor: colors.gold,
  },
  chapterName: {
    marginTop: (KNOB - SEGMENT) / 2 + 3,
    color: colors.textMuted,
    fontSize: 10,
    userSelect: 'none',
  },
  doneChapterName: {
    color: colors.goldStrong,
  },
  activeChapterName: {
    color: colors.text,
    fontWeight: '700',
  },
  knob: {
    position: 'absolute',
    top: 0,
    width: KNOB,
    height: KNOB,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
    borderColor: colors.goldStrong,
    borderWidth: 2,
    borderRadius: KNOB / 2,
  },
  knobText: {
    color: colors.onAccent,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    userSelect: 'none',
  },
  hint: {
    alignItems: 'center',
  },
  hintArrows: {
    color: colors.goldStrong,
    fontSize: 13,
    lineHeight: 14,
  },
  hintText: {
    color: colors.goldStrong,
    fontSize: 10,
    fontWeight: '700',
    userSelect: 'none',
  },
}));
