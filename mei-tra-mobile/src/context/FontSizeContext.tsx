import { createContext, useContext } from 'react';
import { DEFAULT_FONT_SIZE_PRESET, type DisplayFontSizePreset } from '@meitra/game-client/font-size';

/** プロフィールの投影。設定の保存はプロフィールAPIに集約する。 */
export const FontSizeContext = createContext<DisplayFontSizePreset>(DEFAULT_FONT_SIZE_PRESET);

export function useFontSizePreset() {
  return useContext(FontSizeContext);
}

export function useTextScale() {
  return useFontSizePreset() === 'xlarge' ? 1.35 : 1;
}
