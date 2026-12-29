import { splitSuitMarks } from '@meitra/game-client/suit-marks';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/themed';

/** `Text` の中に置く。文の中の♥♦を赤、♠♣を本文の色にする。 */
export function SuitMarks({ children }: { children: string }) {
  const { colors } = useTheme();
  return splitSuitMarks(children).map(({ text, color }, index) =>
    color ? (
      <Text key={index} style={{ color: color === 'red' ? colors.suitRed : colors.text }}>
        {text}
      </Text>
    ) : (
      text
    ),
  );
}
