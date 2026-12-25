import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Image, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { darkPalette } from '@/theme/palette';

const MARK = require('../../../assets/images/meitra-mark.png');

// The plates and the drawings on them look the same in both themes.
const { brass, cloth } = darkPalette;

type Kind = 'play' | 'tutorial';

/** Everything drawn on a plate is brass, lit from the left, with cut-out marks. */
type Brass = { lit: string; shade: string; edge: string };
const FRONT: Brass = { lit: brass.lit, shade: brass.base, edge: '#6d5524' };
const BEHIND: Brass = { lit: brass.shade, shade: '#8a6c2e', edge: '#4a3a18' };

const FIELD = {
  play: { centre: cloth.lit, rim: cloth.base, ink: '#2c0d0a' },
  tutorial: { centre: '#2c7a57', rim: '#173d30', ink: '#0b2219' },
} as const;

const SPADE = 'M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';
const HEART = 'M0 16C-4 9-15 3-15-6C-15-15-4-16 0-8C4-16 15-15 15-6C15 3 4 9 0 16Z';
const CLUB = 'M0-17A8 8 0 0 1 7-5A8 8 0 1 1 2.5 8C3 13 5 15 7 17H-7C-5 15-3 13-2.5 8A8 8 0 1 1-7-5A8 8 0 0 1 0-17Z';
const DIAMOND = 'M0-17L12 0L0 17L-12 0Z';

/** The plate's own colour: the cushion's red for a match, the felt's green for the tutorial. */
export function ChoiceField({ kind }: { kind: Kind }) {
  const { centre, rim } = FIELD[kind];
  return (
    // iOS shrinks an absolutely filled SVG by its parent's padding, so a view fills instead.
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height="100%" width="100%">
        <Defs>
          <RadialGradient cx="50%" cy="38%" id={`field-${kind}`} rx="85%" ry="70%">
            <Stop offset="0" stopColor={centre} />
            <Stop offset="1" stopColor={rim} />
          </RadialGradient>
        </Defs>
        <Rect fill={`url(#field-${kind})`} height="100%" width="100%" />
      </Svg>
    </View>
  );
}

/** For a match, a hand led by Meitra's ace; for the tutorial, a scholar's cap over two cards. */
export function ChoiceArt({ kind }: { kind: Kind }) {
  const { ink } = FIELD[kind];
  return (
    <Svg height={128} style={styles.art} viewBox="0 0 172 128" width="100%">
      {kind === 'play' ? (
        <>
          <Card at="translate(46 76) rotate(-28)" ink={ink} suit={HEART} />
          <Card at="translate(126 76) rotate(28)" ink={ink} suit={DIAMOND} />
          <Card at="translate(64 67) rotate(-14)" ink={ink} suit={CLUB} />
          <Card at="translate(108 67) rotate(14)" ink={ink} suit={CLUB} />
          <Card at="translate(86 64) scale(1.2)" brass={FRONT} ink={ink} />
        </>
      ) : (
        <>
          <Card at="translate(56 50) rotate(-15)" ink={ink} suit={HEART} />
          <Card at="translate(116 50) rotate(15)" ink={ink} suit={SPADE} />
          <ScholarsCap ink={ink} />
        </>
      )}
    </Svg>
  );
}

/** Without a suit it is the ace, with Meitra's mask on the spade. */
function Card({ at, brass = BEHIND, ink, suit }: { at: string; brass?: Brass; ink: string; suit?: string }) {
  return (
    <G transform={at}>
      <Rect fill={brass.edge} height={84} rx={6} width={60} x={-28} y={-40} />
      <Rect fill={brass.lit} height={84} rx={6} width={60} x={-30} y={-42} />
      <Path d="M28.2-40.2Q30-38.6 30-36V36Q30 42 24 42H-20Z" fill={brass.shade} />
      {suit ? (
        <Path d={suit} fill={ink} transform="translate(-17 -28) scale(0.5)" />
      ) : (
        <>
          <Image height={56} href={MARK} width={56} x={-28} y={-28} />
          <Corner ink={ink} />
          <G transform="rotate(180)"><Corner ink={ink} /></G>
        </>
      )}
    </G>
  );
}

function Corner({ ink }: { ink: string }) {
  return (
    <G transform="translate(-22 -32)">
      <Path d="M-4.5 5.5L0-6L4.5 5.5M-2.7 1.8H2.7" fill="none" stroke={ink} strokeLinejoin="round" strokeWidth={1.8} />
      <Path d={SPADE} fill={ink} transform="translate(0 12) scale(0.26)" />
    </G>
  );
}

function ScholarsCap({ ink }: { ink: string }) {
  return (
    <G transform="translate(86 80)">
      <Path d="M-34 6V30C-26 42 26 42 34 30V6Z" fill={FRONT.shade} />
      <Path d="M-34 6V30C-28 38-10 40 0 39V6Z" fill={FRONT.lit} />
      <Path d="M-66-6L0 21L66-6V1L0 28L-66 1Z" fill={FRONT.edge} />
      <Path d="M0-33L66-6L0 21L-66-6Z" fill={FRONT.lit} />
      <Path d="M0-33L66-6L0 21Z" fill={FRONT.shade} />
      <Path d="M0-6L-48 5V28" fill="none" stroke={ink} strokeLinejoin="round" strokeWidth={3} />
      <Ellipse cx={0} cy={-7} fill={ink} rx={6} ry={3} />
      <Path d="M-51 26H-45L-41 46H-55Z" fill={ink} />
    </G>
  );
}

const styles = StyleSheet.create({
  // On the web an SVG without a position is painted under the field.
  art: { position: 'relative' },
});
