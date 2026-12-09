import { StyleSheet, Text, View } from 'react-native';

import { CardArtwork } from './CardArtwork';
import { parseCard } from '@/lib/cards';
import { palette } from '@/theme/palette';
import { radius } from '@/theme/radius';
import { t } from '@/i18n';
import { MINI_CARD_DIMENSIONS } from '@/theme/cards';

/**
 * A rank+suit chip, mirroring the web app's completed-field cards
 * (mei-tra-frontend/components/game/CompletedFields: .cardCorner).
 *
 * Won tricks are read one card at a time only once their pile is turned over,
 * so web deliberately drops the artwork for ordinary cards and prints the rank
 * and suit instead. JOKER and the card back are its two exceptions — neither
 * has a rank/suit pair to print — and this follows it; see below.
 */
export function MiniCard({
  card,
  faceDown = false,
  size = 'small',
}: {
  card: string;
  faceDown?: boolean;
  size?: keyof typeof MINI_CARD_DIMENSIONS;
}) {
  const dimensions = MINI_CARD_DIMENSIONS[size];
  const chipStyle = [styles.chip, dimensions];
  const { rank, suit, isRed } = parseCard(card);
  const ink = isRed ? palette.card.red : palette.card.ink;

  if (faceDown) {
    return (
      <View
        accessibilityLabel={t('a11y.faceDownCard')}
        style={[chipStyle, styles.backChip]}
      >
        <View style={styles.artClip}>
          <CardArtwork card={card} faceDown fill width={dimensions.width} />
        </View>
      </View>
    );
  }

  // JOKER has no rank/suit pair to print, so web drops the text treatment and
  // stretches the artwork across the chip instead (TakenCardPreview ->
  // .jokerCardFace, an <img> at 100%/100%, i.e. object-fit: fill).
  // preserveAspectRatio="none" is what reproduces that fill on the SVG side.
  if (card === 'JOKER') {
    return (
      <View accessibilityLabel={t('a11y.joker')} style={chipStyle}>
        {/* The clip lives on an inner view, as in PlayingCard: `overflow:
            hidden` on the chip itself would set masksToBounds and swallow the
            iOS layer shadow, which is painted outside the layer bounds. */}
        <View style={styles.artClip}>
          <CardArtwork card={card} fill width={dimensions.width} />
        </View>
      </View>
    );
  }

  return (
    <View accessibilityLabel={card} style={chipStyle}>
      <Text style={[styles.rank, size === 'large' && styles.largeRank, { color: ink }]}>{rank}</Text>
      <Text style={[styles.suit, size === 'large' && styles.largeSuit, { color: ink }]}>{suit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    // Web's .cardCorner uses margin: 0 -0.16rem — barely overlapping, so every
    // card in a won set stays readable. A face-down-style stack would hide all
    // but the last one.
    marginHorizontal: -2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.card.face,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 1,
    elevation: 1,
  },
  backChip: {
    // The card back carries its own edge, so the ivory face colour would show
    // as a rim around it.
    backgroundColor: palette.card.back,
  },
  artClip: {
    ...StyleSheet.absoluteFillObject,
    // Web's .cardCorner clips with overflow: hidden so the joker artwork takes
    // the chip's rounded corners instead of squaring them off.
    overflow: 'hidden',
    borderRadius: radius.sm,
  },
  largeRank: { fontSize: 16, lineHeight: 18 },
  largeSuit: { fontSize: 17, lineHeight: 19 },
  rank: {
    fontSize: 11,
    fontWeight: '900',
    lineHeight: 12,
  },
  suit: {
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 13,
  },
});
