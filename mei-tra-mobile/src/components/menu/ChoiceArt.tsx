import Svg, { G, Path, Rect } from 'react-native-svg';

import { ICONS } from './icons';
import { palette } from '@/theme/palette';

const CARD = { width: 40, height: 56 };

interface FannedCard {
  suit: 'spade' | 'heart' | 'club';
  x: number;
  y: number;
  turn: number;
  /** Moves the suit towards the part of the card that shows. */
  shift: number;
}

const HAND: FannedCard[] = [
  { suit: 'club', x: 8, y: 14, turn: -20, shift: -6 },
  { suit: 'heart', x: 60, y: 14, turn: 20, shift: 6 },
  { suit: 'spade', x: 34, y: 6, turn: 0, shift: 0 },
];

const LESSON: FannedCard[] = [{ suit: 'spade', x: 30, y: 6, turn: -8, shift: 0 }];

/** A dealt hand for a match; one card and the finger playing it for the tutorial. */
export function ChoiceArt({ kind }: { kind: 'play' | 'tutorial' }) {
  return (
    <Svg height={76} viewBox="0 0 108 76" width={108}>
      {(kind === 'play' ? HAND : LESSON).map(({ suit, x, y, turn, shift }) => (
        <G key={suit} transform={`rotate(${turn} ${x + CARD.width / 2} ${y + CARD.height / 2})`}>
          <Rect
            {...CARD}
            fill={palette.card.face}
            rx={5}
            stroke={palette.accent.base}
            strokeWidth={1.5}
            x={x}
            y={y}
          />
          <Path
            d={ICONS[suit]}
            fill={suit === 'heart' ? palette.card.red : palette.card.ink}
            transform={`translate(${x + 7 + shift} ${y + 15}) scale(0.1)`}
          />
        </G>
      ))}
      {kind === 'tutorial' ? (
        <Path
          d={ICONS.hand}
          fill={palette.accent.strong}
          stroke={palette.surface.raised2}
          strokeWidth={18}
          transform="translate(48 28) scale(0.18)"
        />
      ) : null}
    </Svg>
  );
}
