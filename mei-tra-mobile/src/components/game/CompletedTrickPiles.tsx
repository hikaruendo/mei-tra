import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { MiniCard } from '@/components/game/MiniCard';
import { themedStyles } from '@/theme/themed';
import { MINI_CARD_DIMENSIONS } from '@/theme/cards';
import { t } from '@/i18n';
import { completedFieldKey } from '@meitra/game-client/completed-field';
import type { CompletedFieldContract } from '@meitra/contracts/game';

/** 取得した組は大きな札で表示し、閉じた束では各札の端を残す。 */
const CARD_SIZE = MINI_CARD_DIMENSIONS.large;
const CLOSED_OVERLAP = -20;
const OPEN_OVERLAP = -4;
const FLIP_MS = 260;
/** Staggered so the four cards read as one movement. Matches web. */
const FLIP_STAGGER_MS = 55;

function TrickCard({
  card,
  index,
  open,
  reducedMotion,
}: {
  card: string;
  index: number;
  open: boolean;
  reducedMotion: boolean;
}) {
  const styles = useStyles();
  const flip = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    const target = open ? 1 : 0;
    if (reducedMotion) {
      flip.setValue(target);
      return;
    }

    const animation = Animated.timing(flip, {
      toValue: target,
      duration: FLIP_MS,
      delay: index * FLIP_STAGGER_MS,
      // JS driver: marginHorizontal is a layout property and the native driver
      // only handles transforms and opacity. TurnClock uses it for the same
      // reason.
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [flip, index, open, reducedMotion]);

  const rotate = flip.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const marginLeft = flip.interpolate({
    inputRange: [0, 1],
    outputRange: [CLOSED_OVERLAP, OPEN_OVERLAP],
  });

  // Which face shows is driven by opacity, not backfaceVisibility: react
  // native web renders the rotation with transform-style flat, so the two
  // faces are not in the parent's 3D space and their backfaces never turn
  // away. Swapping at the halfway point of the rotation gives the same read
  // and behaves the same on both platforms.
  const backOpacity = flip.interpolate({
    inputRange: [0, 0.499, 0.5, 1],
    outputRange: [1, 1, 0, 0],
  });
  const frontOpacity = flip.interpolate({
    inputRange: [0, 0.499, 0.5, 1],
    outputRange: [0, 0, 1, 1],
  });

  return (
    <Animated.View
      style={[
        styles.slot,
        index === 0 ? null : { marginLeft },
        { transform: [{ perspective: 400 }, { rotateY: rotate }] },
      ]}
    >
      <Animated.View style={[styles.face, { opacity: backOpacity }]}>
        <MiniCard card={card} faceDown size="large" />
      </Animated.View>
      {/* Rotated back the other way so the parent's flip does not mirror the
          rank and suit. */}
      <Animated.View
        style={[styles.face, styles.frontFace, { opacity: frontOpacity }]}
      >
        <MiniCard card={card} size="large" />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The tricks this player's team has won, laid face-down. Selecting a pile
 * turns its whole four-card set over. Any number can be open at once, and
 * selecting an open pile turns it back over.
 */
export function CompletedTrickPiles({
  fields,
  reducedMotion,
}: {
  fields: CompletedFieldContract[];
  reducedMotion?: boolean | null;
}) {
  const styles = useStyles();
  const [openedKeys, setOpenedKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const toggle = (key: string) =>
    setOpenedKeys((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });

  // Holds the row's height before the first won trick, so the board does not
  // move up when it arrives.
  if (fields.length === 0) return <View style={styles.scroll} testID="trick-piles-placeholder" />;

  return (
    <ScrollView horizontal style={styles.scroll} contentContainerStyle={styles.wrap}
      showsHorizontalScrollIndicator={false} testID="completed-trick-piles">
      {fields.map((field, index) => {
        const key = completedFieldKey(field);
        // Read straight from the set rather than pruning it: a new round
        // arrives as an empty list and the keys simply stop matching, so
        // nothing has to reset the state.
        const isOpen = openedKeys.has(key);

        return (
          <Pressable
            accessibilityLabel={t(
              isOpen ? 'board.hideTrick' : 'board.revealTrick',
              { index: index + 1 },
            )}
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            key={key}
            onPress={() => toggle(key)}
            style={styles.pile}
            testID={`trick-pile-${index}`}
          >
            {field.cards.map((card, cardIndex) => (
              <TrickCard
                card={card}
                index={cardIndex}
                key={cardIndex}
                open={isOpen}
                reducedMotion={Boolean(reducedMotion)}
              />
            ))}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  scroll: {
    flexGrow: 0,
    height: CARD_SIZE.height + 12,
  },
  wrap: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  pile: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 2,
    borderRadius: 4,
    backgroundColor: colors.backgroundElevated,
  },
  slot: {
    width: CARD_SIZE.width,
    height: CARD_SIZE.height,
  },
  face: {
    ...StyleSheet.absoluteFill,
    // Centred so MiniCard's own marginHorizontal (which it carries for the
    // face-up tally elsewhere) cancels out instead of shifting the card.
    alignItems: 'center',
    justifyContent: 'center',
  },
  frontFace: {
    transform: [{ rotateY: '180deg' }],
  },
}));
