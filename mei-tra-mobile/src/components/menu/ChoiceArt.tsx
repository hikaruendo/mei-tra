import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/palette';

const CARD = { width: 88, height: 132 };
const ACE = require('../../../assets/images/meitra-ace.png');
const ACE_OF_HEARTS = require('@meitra/game-client/assets/densho/styled/medium/A_H.webp');
const ACE_OF_CLUBS = require('@meitra/game-client/assets/densho/styled/medium/A_C.webp');

/**
 * For a match, the ace turned up between two face-down cards; for the tutorial,
 * a scholar's cap laid over two cards.
 */
export function ChoiceArt({ kind }: { kind: 'play' | 'tutorial' }) {
  return (
    <View style={styles.art}>
      {kind === 'play' ? (
        <>
          <FaceDown x={-46} turn="-16deg" />
          <FaceDown x={46} turn="16deg" />
          <Fade />
          <View style={[styles.card, styles.lit]}>
            <Image accessible={false} source={ACE} style={styles.ace} />
          </View>
        </>
      ) : (
        <>
          <FaceUp source={ACE_OF_CLUBS} x={18} turn="13deg" />
          <FaceUp source={ACE_OF_HEARTS} x={-18} turn="-9deg" />
          <Fade />
          <ScholarsCap />
        </>
      )}
    </View>
  );
}

/** The cards behind sink into the plate. */
function Fade() {
  return (
    <Svg height={FADE} style={styles.fade} width="100%">
      <Defs>
        <LinearGradient id="card-fade" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={palette.surface.raised2} stopOpacity={0} />
          <Stop offset="1" stopColor={palette.surface.raised2} />
        </LinearGradient>
      </Defs>
      <Rect fill="url(#card-fade)" height="100%" width="100%" />
    </Svg>
  );
}

function FaceDown({ x, turn }: { x: number; turn: string }) {
  return (
    <View style={[styles.card, styles.back, { transform: [{ translateX: x }, { translateY: 18 }, { rotate: turn }] }]}>
      <View style={styles.backLine} />
    </View>
  );
}

function FaceUp({ source, x, turn }: { source: ImageSourcePropType; x: number; turn: string }) {
  return (
    <View style={[styles.card, { transform: [{ translateX: x }, { rotate: turn }] }]}>
      <Image accessible={false} source={source} style={styles.face} />
    </View>
  );
}

/** Black cloth edged in brass, with a brass tassel. */
function ScholarsCap() {
  return (
    <Svg height={72} style={styles.cap} viewBox="0 0 148 90" width={118}>
      <Defs>
        <LinearGradient id="cap-board" x1="0" x2="1" y1="0" y2="1">
          <Stop offset="0" stopColor="#3a3d3a" />
          <Stop offset="1" stopColor="#0e100f" />
        </LinearGradient>
        <LinearGradient id="cap-band" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor="#0b0d0c" />
          <Stop offset="0.45" stopColor="#2c2f2c" />
          <Stop offset="1" stopColor="#0b0d0c" />
        </LinearGradient>
      </Defs>
      <Path
        d="M38 40V70C46 80 102 80 110 70V40Z"
        fill="url(#cap-band)"
        stroke={palette.accent.base}
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
      <Path d="M4 31L74 58L144 31V36L74 63L4 36Z" fill={palette.accent.base} />
      <Path
        d="M74 4L144 31L74 58L4 31Z"
        fill="url(#cap-board)"
        stroke={palette.accent.strong}
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
      <Path d="M74 31L22 42V64" fill="none" stroke={palette.accent.strong} strokeLinejoin="round" strokeWidth={2.5} />
      <Path d="M74 28A6 3 0 1 1 73.9 28Z" fill={palette.accent.strong} />
      <Path d="M19 62H25L28 84H16Z" fill={palette.accent.strong} />
      <Path d="M18 67H26" stroke={palette.accent.pressed} strokeWidth={2} />
    </Svg>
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
  lit: { top: 6, boxShadow: `0 -3px 14px ${palette.accent.base}` },
  face: { width: 74, height: 111, borderRadius: 7 },
  // The framed ace is a little wider than the deck's cards.
  ace: { width: CARD.width, height: CARD.width * (228 / 176) },
  back: {
    ...CARD,
    padding: 5,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    backgroundColor: palette.surface.felt,
  },
  backLine: { flex: 1, borderWidth: 1, borderColor: palette.accent.pressed, borderRadius: 3 },
  cap: { position: 'absolute', top: 48 },
  fade: { position: 'absolute', bottom: 0 },
});
