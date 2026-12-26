import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Image, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

import { darkPalette } from '@/theme/palette';

const MARK = require('../../../assets/images/meitra-mark.png');

// The plates and the drawings on them look the same in both themes.
const { cloth } = darkPalette;

type Kind = 'play' | 'tutorial';

const FIELD = {
  play: { centre: cloth.lit, rim: cloth.base },
  tutorial: { centre: '#2c7a57', rim: '#173d30' },
} as const;

/** Handmade paper, sumi ink and cherry blossom, as in the garden behind. */
const PAPER = { lit: '#f6edd8', base: '#e6d7b6', shade: '#c9b48a', edge: '#6b5436' };
const INK = '#231713';
const VERMILION = '#a8382c';
const WOOD = { lit: '#7d5233', base: '#4a2c1a', dark: '#2a170d' };
const BLOSSOM = ['#f9e3e8', '#f0c3cf'];
const HEART_OF_BLOSSOM = '#b0617a';

const SPADE = 'M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';
const HEART = 'M0 16C-4 9-15 3-15-6C-15-15-4-16 0-8C4-16 15-15 15-6C15 3 4 9 0 16Z';
const CLUB = 'M0-17A8 8 0 0 1 7-5A8 8 0 1 1 2.5 8C3 13 5 15 7 17H-7C-5 15-3 13-2.5 8A8 8 0 1 1-7-5A8 8 0 0 1 0-17Z';
const DIAMOND = 'M0-17L12 0L0 17L-12 0Z';
const PETAL = 'M0 0C-5.5-3-6-8-2.2-10L0-8.4L2.2-10C6-8 5.5-3 0 0Z';
const TURNS = [0, 72, 144, 216, 288];

/** Linked circles as on the cushion for a match, waves for the tutorial. */
const CIRCLES = [[0, 0], [24, 0], [0, 24], [24, 24], [12, 12]];
const WAVES = 'M0 12A12 12 0 0 1 24 12M4 12A8 8 0 0 1 20 12M8 12A4 4 0 0 1 16 12M-12 24A12 12 0 0 1 12 24M-8 24A8 8 0 0 1 8 24M-4 24A4 4 0 0 1 4 24M12 24A12 12 0 0 1 36 24M16 24A8 8 0 0 1 32 24M20 24A4 4 0 0 1 28 24';

/** The plate's own cloth: the cushion's red for a match, the felt's green for the tutorial. */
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
          <Pattern height={24} id={`weave-${kind}`} patternUnits="userSpaceOnUse" width={24} x={0} y={0}>
            <G fill="none" stroke={PAPER.base} strokeOpacity={0.1} strokeWidth={1}>
              {kind === 'play'
                ? CIRCLES.map(([cx, cy]) => <Circle cx={cx} cy={cy} key={`${cx}-${cy}`} r={12} />)
                : <Path d={WAVES} />}
            </G>
          </Pattern>
        </Defs>
        <Rect fill={`url(#field-${kind})`} height="100%" width="100%" />
        <Rect fill={`url(#weave-${kind})`} height="100%" width="100%" />
      </Svg>
    </View>
  );
}

/** For a match, a hand led by Meitra's ace; for the tutorial, a scroll of the suits. */
export function ChoiceArt({ kind }: { kind: Kind }) {
  return (
    <Svg height={128} style={styles.art} viewBox="0 0 172 128" width="100%">
      <Defs>
        <LinearGradient id={`paper-${kind}`} x1="0" x2="1" y1="0" y2="1">
          <Stop offset="0" stopColor={PAPER.lit} />
          <Stop offset="1" stopColor={PAPER.base} />
        </LinearGradient>
        <LinearGradient id={`roll-${kind}`} x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={PAPER.shade} />
          <Stop offset="0.35" stopColor={PAPER.lit} />
          <Stop offset="1" stopColor={PAPER.shade} />
        </LinearGradient>
      </Defs>
      {kind === 'play' ? (
        <>
          <Card at="translate(46 78) rotate(-27) scale(0.92)" red suit={HEART} />
          <Card at="translate(126 78) rotate(27) scale(0.92)" red suit={DIAMOND} />
          <Card at="translate(64 69) rotate(-14) scale(0.96)" suit={CLUB} />
          <Card at="translate(108 69) rotate(14) scale(0.96)" suit={SPADE} />
          <Card at="translate(86 64) scale(1.16)" />
          <Sprig at="translate(28 111) rotate(-14)" />
        </>
      ) : (
        <>
          <Scroll />
          <Sprig at="translate(146 111) scale(-1 1) rotate(-14)" />
        </>
      )}
    </Svg>
  );
}

/** Without a suit it is the ace, with Meitra's mask on the spade. */
function Card({ at, red = false, suit }: { at: string; red?: boolean; suit?: string }) {
  return (
    <G transform={at}>
      <Rect fill={INK} fillOpacity={0.35} height={86} rx={5} width={60} x={-28} y={-40} />
      <Rect fill="url(#paper-play)" height={84} rx={5} stroke={PAPER.edge} strokeWidth={0.8} width={60} x={-30} y={-42} />
      {suit ? (
        ['translate(-19 -29) scale(0.5)', 'translate(19 29) rotate(180) scale(0.5)'].map((corner) => (
          <Path d={suit} fill={red ? VERMILION : INK} key={corner} transform={corner} />
        ))
      ) : (
        <>
          <Image height={56} href={MARK} width={56} x={-28} y={-28} />
          <Corner />
          <G transform="rotate(180)"><Corner /></G>
        </>
      )}
    </G>
  );
}

function Corner() {
  return (
    <G transform="translate(-22 -32)">
      <Path d="M-4.5 5.5L0-6L4.5 5.5M-2.7 1.8H2.7" fill="none" stroke={INK} strokeLinejoin="round" strokeWidth={1.8} />
      <Path d={SPADE} fill={INK} transform="translate(0 12) scale(0.26)" />
    </G>
  );
}

function Scroll() {
  return (
    <G transform="rotate(-6 86 64)">
      <Path d="M28 34H146V100H28Z" fill={INK} fillOpacity={0.35} />
      <Path d="M28 28H144V96H28Z" fill="url(#paper-tutorial)" />
      <Path d="M28 28H144V33H28ZM28 91H144V96H28Z" fill={VERMILION} />
      <Path d="M28 34.5H144M28 89.5H144" stroke={PAPER.shade} strokeWidth={0.8} />
      <Path d={SPADE} fill={INK} transform="translate(106 48.5) scale(0.68)" />
      <Path d={HEART} fill={VERMILION} transform="translate(62 48.5) scale(0.68)" />
      <Path d={CLUB} fill={INK} transform="translate(62 75.5) scale(0.68)" />
      <Path d={DIAMOND} fill={VERMILION} transform="translate(106 75.5) scale(0.68)" />
      <Roller x={20} width={14} />
      <Roller x={134} width={20} />
    </G>
  );
}

function Roller({ x, width }: { x: number; width: number }) {
  const middle = x + width / 2;
  return (
    <>
      <Rect fill={WOOD.dark} height={92} rx={2} width={7} x={middle - 3.5} y={16} />
      <Rect fill={WOOD.lit} height={92} rx={1} width={2} x={middle - 2} y={16} />
      <Rect fill={WOOD.base} height={5} rx={2} width={11} x={middle - 5.5} y={13} />
      <Rect fill={WOOD.base} height={5} rx={2} width={11} x={middle - 5.5} y={106} />
      <Rect fill="url(#roll-tutorial)" height={74} rx={2} stroke={PAPER.edge} strokeWidth={0.8} width={width} x={x} y={25} />
      <Path d={`M${x} 31H${x + width}M${x} 93H${x + width}`} stroke={VERMILION} strokeWidth={5} />
    </>
  );
}

/** A twig of the garden's cherry tree. */
function Sprig({ at }: { at: string }) {
  return (
    <G transform={at}>
      <Path d="M-26 4C-10 2 4-2 20-10C28-13 36-13 44-17C36-11 29-9 22-6C6 2-8 6-26 7Z" fill={WOOD.dark} />
      <Blossom at="translate(-6 -4) rotate(10) scale(1.15)" />
      <Blossom at="translate(16 -2) rotate(40)" tone={1} />
      <Blossom at="translate(30 -17) rotate(-12) scale(0.85)" />
    </G>
  );
}

function Blossom({ at, tone = 0 }: { at: string; tone?: number }) {
  return (
    <G transform={at}>
      {TURNS.map((turn) => (
        <Path d={PETAL} fill={BLOSSOM[tone]} key={turn} stroke={HEART_OF_BLOSSOM} strokeOpacity={0.45} strokeWidth={0.5} transform={`rotate(${turn})`} />
      ))}
      {TURNS.map((turn) => (
        <Path d="M0 0V-4.4" key={turn} stroke={HEART_OF_BLOSSOM} strokeWidth={0.6} transform={`rotate(${turn + 36})`} />
      ))}
      <Circle fill={HEART_OF_BLOSSOM} r={1.1} />
    </G>
  );
}

const styles = StyleSheet.create({
  // On the web an SVG without a position is painted under the field.
  art: { position: 'relative' },
});
