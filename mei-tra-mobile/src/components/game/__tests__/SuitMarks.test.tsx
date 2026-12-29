import TestRenderer from 'react-test-renderer';
import { StyleSheet, Text as NativeText } from 'react-native';
import type { TextStyle } from 'react-native';

import { SuitMarks } from '@/components/game/SuitMarks';
import { Text } from '@/components/ui/Text';
import { ThemeContext, themes, type ThemeName } from '@/theme/themed';

interface Rendered {
  root: { findAllByType: (type: unknown) => { props: { children: unknown; style?: unknown } }[] };
}

const colorsOfMarks = (theme: ThemeName) => {
  let renderer!: Rendered;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(
      <ThemeContext.Provider value={themes[theme]}>
        <Text>
          <SuitMarks>ヘル（♥）とダイヤ（♦）、ズッペ（♠）とクラブ（♣）</SuitMarks>
        </Text>
      </ThemeContext.Provider>,
    ) as unknown as Rendered;
  });
  // 先頭は文全体の Text。
  return renderer.root.findAllByType(NativeText).slice(1).map(({ props }) => [
    props.children,
    (StyleSheet.flatten(props.style as TextStyle) ?? {}).color,
  ]);
};

describe('SuitMarks', () => {
  it.each(['dark', 'light'] as const)('colours only the marks (%s)', (theme) => {
    const { suitRed, text } = themes[theme].colors;
    expect(suitRed).not.toBe(text);
    expect(colorsOfMarks(theme)).toEqual([
      ['♥', suitRed],
      ['♦', suitRed],
      ['♠', text],
      ['♣', text],
    ]);
  });
});
