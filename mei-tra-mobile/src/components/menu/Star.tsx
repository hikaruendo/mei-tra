import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme/themed';

const OUTLINE =
  'M32.0 4.5L39.7 22.9L59.6 24.5L44.4 37.5L49.0 57.0L32.0 46.5L15.0 57.0L19.6 37.5L4.4 24.5L24.3 22.9Z';
// The half of each point turned away from the light.
const SHADE =
  'M32.0 33.5L32.0 4.5L39.7 22.9ZM32.0 33.5L59.6 24.5L44.4 37.5ZM32.0 33.5L49.0 57.0L32.0 46.5ZM32.0 33.5L15.0 57.0L19.6 37.5ZM32.0 33.5L4.4 24.5L24.3 22.9Z';

/** A five-pointed star in two tones of brass, or only its dashed outline. */
export function Star({ size, outline = false }: { size: number; outline?: boolean }) {
  const { palette } = useTheme();
  return (
    <Svg height={size} viewBox="0 0 64 64" width={size}>
      {outline ? (
        <Path
          d={OUTLINE}
          fill="none"
          stroke={palette.accent.base}
          strokeDasharray="4 3"
          strokeLinejoin="round"
          strokeWidth={1.5}
        />
      ) : (
        <>
          <Path
            d={OUTLINE}
            fill={palette.brass.lit}
            stroke={palette.brass.lit}
            strokeLinejoin="round"
            strokeWidth={2}
          />
          <Path d={SHADE} fill={palette.brass.shade} />
        </>
      )}
    </Svg>
  );
}
