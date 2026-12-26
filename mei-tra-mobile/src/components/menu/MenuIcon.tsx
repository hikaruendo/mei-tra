import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export type MenuIconName = 'ranking' | 'records' | 'rules' | 'chat' | 'options';

/** The gold of the cushion's cord, and the paper, ink and lacquer of the plates for a match and the tutorial. */
const GOLD = { shine: '#fff0bd', lit: '#ecc972', base: '#bf8f36', dark: '#6f4a17' };
const PAPER = { lit: '#fbf4e2', base: '#e2d0a8', shade: '#b89c68' };
const LACQUER = { lit: '#cf4a38', base: '#9c2c23', dark: '#5c1613' };
const IRON = { lit: '#4c5a5c', base: '#263133', dark: '#10181a' };
const INK = '#231713';
const OUTLINE = '#2a170d';

const SPADE = 'M0-16C5-8 15-3 15 6C15 13 7 15 2.5 10C3 14 4.5 16 7 18H-7C-4.5 16-3 14-2.5 10C-7 15-15 13-15 6C-15-3-5-8 0-16Z';
const PETAL = 'M32 32C25 28 24.5 21 29 18.5L32 21L35 18.5C39.5 21 39 28 32 32Z';
const PETALS = [0, 72, 144, 216, 288];

const DRAWINGS = { ranking: Helmet, records: Tallies, rules: BoundBook, chat: PaperBubble, options: SwordGuard };

/** An entrance's picture: a thing from a Japanese house, lit from the upper left like the cushion. */
export function MenuIcon({ name, size }: { name: MenuIconName; size: number }) {
  const Drawing = DRAWINGS[name];
  const fill = (material: string) => `url(#${name}-${material})`;
  return (
    <Svg height={size} viewBox="0 0 64 64" width={size}>
      <Defs>
        <LinearGradient id={`${name}-gold`} x1="0" x2="0.7" y1="0" y2="1">
          <Stop offset="0" stopColor={GOLD.shine} />
          <Stop offset="0.35" stopColor={GOLD.lit} />
          <Stop offset="1" stopColor={GOLD.base} />
        </LinearGradient>
        <LinearGradient id={`${name}-paper`} x1="0" x2="0.6" y1="0" y2="1">
          <Stop offset="0" stopColor={PAPER.lit} />
          <Stop offset="1" stopColor={PAPER.base} />
        </LinearGradient>
        <LinearGradient id={`${name}-lacquer`} x1="0" x2="0.6" y1="0" y2="1">
          <Stop offset="0" stopColor={LACQUER.lit} />
          <Stop offset="1" stopColor={LACQUER.base} />
        </LinearGradient>
        <LinearGradient id={`${name}-iron`} x1="0" x2="0.6" y1="0" y2="1">
          <Stop offset="0" stopColor={IRON.lit} />
          <Stop offset="1" stopColor={IRON.base} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={32} cy={59} fill="#000" fillOpacity={0.28} rx={23} ry={3.5} />
      <Drawing fill={fill} />
    </Svg>
  );
}

type DrawingProps = { fill: (material: 'gold' | 'paper' | 'lacquer' | 'iron') => string };

/** Ranking: a commander's helmet. */
function Helmet({ fill }: DrawingProps) {
  return (
    <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.4}>
      <Path d="M15 36C9 41 6 48 5 55C11 58 17 58 21 55L24 42ZM49 36C55 41 58 48 59 55C53 58 47 58 43 55L40 42Z" fill={fill('lacquer')} />
      <Path d="M12 41C16 42 20 43 23 45M8.5 47C13 49 18 50 22 50M52 41C48 42 44 43 41 45M55.5 47C51 49 46 50 42 50" fill="none" stroke={GOLD.lit} strokeWidth={1.3} />
      <Path d="M14 39C13 24 21 15 32 15C43 15 51 24 50 39Z" fill={fill('iron')} />
      <Path d="M24 18C21 24 20 31 20 38M40 18C43 24 44 31 44 38" fill="none" stroke={GOLD.base} strokeWidth={1} />
      <Path d="M10 41C16 33 48 33 54 41C47 44 40 42 32 42C24 42 17 44 10 41Z" fill={fill('gold')} />
      <Path d="M29 34C18 31 10 21 13 5C15 5 17 7 18 9C18 18 23 24 31 27ZM35 34C46 31 54 21 51 5C49 5 47 7 46 9C46 18 41 24 33 27Z" fill={fill('gold')} />
      <Circle cx={32} cy={29} fill={fill('gold')} r={7} />
      <Circle cx={32} cy={29} fill={LACQUER.base} r={3.8} strokeWidth={1} />
    </G>
  );
}

const TALLIES = [
  { x: 8, top: 34, material: 'paper' },
  { x: 25, top: 21, material: 'lacquer' },
  { x: 42, top: 7, material: 'gold' },
] as const;

/** Records: score tallies standing in a lacquered rack. */
function Tallies({ fill }: DrawingProps) {
  return (
    <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.4}>
      {TALLIES.map(({ x, top, material }) => (
        <G key={x}>
          <Path d={`M${x} ${top + 5}L${x + 7} ${top}L${x + 14} ${top + 5}V52H${x}Z`} fill={fill(material)} />
          <Path d={`M${x + 2.5} ${top + 7}V49`} stroke="#fff" strokeOpacity={0.45} strokeWidth={1.5} />
          <Circle cx={x + 7} cy={top + 7} fill={OUTLINE} r={1.5} stroke="none" />
        </G>
      ))}
      <Rect fill={fill('iron')} height={9} rx={2} width={58} x={3} y={48} />
      <Path d="M6 50.500H58" stroke={GOLD.lit} strokeWidth={1.3} />
    </G>
  );
}

/** Rules: a thread-bound book. */
function BoundBook({ fill }: DrawingProps) {
  return (
    <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.4}>
      <Path d="M13 10H53V58H13Z" fill={PAPER.shade} />
      <Path d="M51 12V56M16 56H51" stroke={PAPER.lit} strokeWidth={1.5} />
      <Rect fill={fill('lacquer')} height={49} rx={1.5} width={39} x={10} y={6} />
      <Path d="M17 6V55M10 13H17M10 24.500H17M10 36.500H17M10 48H17" stroke={GOLD.lit} strokeWidth={1.6} />
      <Rect fill={fill('paper')} height={35} width={17} x={25} y={12} />
      <Path d={SPADE} fill={INK} stroke="none" transform="translate(33.5 23) scale(0.4)" />
      <Path d="M33.5 33V42" stroke={INK} strokeLinecap="round" strokeWidth={2.4} />
    </G>
  );
}

/** AI chat: a speech bubble cut from handmade paper. */
function PaperBubble({ fill }: DrawingProps) {
  return (
    <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.4}>
      <Path d="M32 7C48 7 60 16 60 29C60 42 48 51 32 51C29 51 26 50.7 23 50C19 54 14 57 7 57C10 53 12 49 12 45C7 41 4 35 4 29C4 16 16 7 32 7Z" fill={fill('gold')} />
      <Path d="M32 11C46 11 56 18.5 56 29C56 39.5 46 47 32 47C28 47 25 46.5 22 45.500C20 48.5 17.5 51 14.5 52.500C16 49 16.5 46 16 43C11 39.5 8 34.5 8 29C8 18.5 18 11 32 11Z" fill={fill('paper')} strokeWidth={0.9} />
      <G stroke="none">
        <Circle cx={20} cy={29} fill={INK} r={4} />
        <Circle cx={32} cy={29} fill={LACQUER.base} r={4} />
        <Circle cx={44} cy={29} fill={INK} r={4} />
      </G>
    </G>
  );
}

/** Options: a sword guard cut like a gear, with a cherry blossom on it. */
function SwordGuard({ fill }: DrawingProps) {
  return (
    <G stroke={OUTLINE} strokeLinejoin="round" strokeWidth={1.4}>
      <Path d={GUARD} fill={fill('gold')} />
      <Circle cx={32} cy={32} fill={fill('iron')} r={18.5} />
      <Circle cx={32} cy={32} fill="none" r={15.8} stroke={GOLD.base} strokeWidth={1} />
      {PETALS.map((turn) => (
        <Path d={PETAL} fill={fill('gold')} key={turn} strokeWidth={0.9} transform={`rotate(${turn} 32 32)`} />
      ))}
      <Circle cx={32} cy={32} fill={LACQUER.base} r={3.2} strokeWidth={0.9} />
    </G>
  );
}

const TEETH = 8;
/** Eight rounded teeth around the middle of the 64 × 64 grid. */
const GUARD = `${Array.from({ length: TEETH }, (_, tooth) => {
  const at = (radius: number, turn: number) => {
    const angle = ((tooth + turn) / TEETH) * Math.PI * 2 - Math.PI / 2;
    return `${(32 + radius * Math.cos(angle)).toFixed(2)} ${(32 + radius * Math.sin(angle)).toFixed(2)}`;
  };
  return `${tooth ? 'L' : 'M'}${at(22.5, -0.29)}L${at(28, -0.2)}Q${at(29.5, 0)} ${at(28, 0.2)}L${at(22.5, 0.29)}`;
}).join('')}Z`;
