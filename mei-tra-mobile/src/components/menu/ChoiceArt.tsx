import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/palette';

const CARD = { width: 88, height: 132 };
const ACE = require('../../../assets/images/meitra-card.png');
const KING_OF_HEARTS = require('@meitra/game-client/assets/densho/styled/medium/K_H.webp');
const KING_OF_SPADES = require('@meitra/game-client/assets/densho/styled/medium/K_S.webp');
const QUEEN_OF_DIAMONDS = require('@meitra/game-client/assets/densho/styled/medium/Q_D.webp');

const SIDES = [
  { x: -46, turn: '-16deg' },
  { x: 46, turn: '16deg' },
];

/**
 * The deck's own court cards rising out of the plate for a match; for the
 * tutorial, the ace of the logo turned up between two face-down cards.
 */
export function ChoiceArt({ kind }: { kind: 'play' | 'tutorial' }) {
  const faces: ImageSourcePropType[] = kind === 'play' ? [KING_OF_HEARTS, QUEEN_OF_DIAMONDS] : [];
  return (
    <View style={styles.art}>
      {SIDES.map(({ x, turn }, index) => (
        <View
          key={x}
          style={[styles.card, { transform: [{ translateX: x }, { translateY: 18 }, { rotate: turn }] }]}
        >
          {faces[index]
            ? (
              <>
                <Image accessible={false} source={faces[index]} style={styles.court} />
                <View style={styles.shade} />
              </>
            )
            : <View style={styles.back}><View style={styles.backLine} /></View>}
        </View>
      ))}
      <View style={[styles.card, styles.lit]}>
        <Image
          accessible={false}
          source={kind === 'play' ? KING_OF_SPADES : ACE}
          style={kind === 'play' ? styles.court : styles.ace}
        />
      </View>
      <Svg height={FADE} style={styles.fade} width="100%">
        <Defs>
          <LinearGradient id={`fade-${kind}`} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={palette.surface.raised2} stopOpacity={0} />
            <Stop offset="1" stopColor={palette.surface.raised2} />
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#fade-${kind})`} height="100%" width="100%" />
      </Svg>
    </View>
  );
}

const FADE = 28;

const styles = StyleSheet.create({
  art: { alignSelf: 'stretch', height: 128, alignItems: 'center', overflow: 'hidden' },
  card: {
    position: 'absolute',
    top: 12,
    borderRadius: 7,
    boxShadow: '0 3px 8px rgba(0, 0, 0, 0.5)',
  },
  lit: { boxShadow: `0 0 18px ${palette.accent.base}` },
  court: { ...CARD, borderRadius: 7 },
  // The logo's card is a little wider than the deck's.
  ace: { width: CARD.width, height: CARD.width * (228 / 176) },
  shade: { position: 'absolute', inset: 0, borderRadius: 7, backgroundColor: 'rgba(0, 0, 0, 0.38)' },
  back: {
    ...CARD,
    padding: 5,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    borderRadius: 7,
    backgroundColor: palette.surface.felt,
  },
  backLine: { flex: 1, borderWidth: 1, borderColor: palette.accent.pressed, borderRadius: 3 },
  fade: { position: 'absolute', bottom: 0 },
});
