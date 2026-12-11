import {
  DEFAULT_FONT_SIZE_PRESET,
  DEFAULT_THEME_PREFERENCE,
  FONT_SIZE_PRESETS,
  FONT_SIZE_PRESET_ORDER,
  FONT_SIZE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  normalizeUserPreferences,
  readStoredFontSizePreset,
  readStoredThemePreference,
} from '@/lib/preferences';

describe('preferences helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes missing fontSize to standard', () => {
    expect(
      normalizeUserPreferences({
        notifications: false,
        sound: true,
        theme: 'light',
      }),
    ).toEqual({
      notifications: false,
      sound: true,
      theme: 'light',
      fontSize: 'standard',
      startPlayerAnimation: true,
      cardDesign: 'standard',
      handSortDirection: 'strong-right',
      gameLogLearningEnabled: true,
      defaultPointsToWin: 17,
    });
  });

  it('defaults learning data on without overriding an explicit opt-out', () => {
    expect(normalizeUserPreferences({}).gameLogLearningEnabled).toBe(true);
    expect(normalizeUserPreferences({gameLogLearningEnabled:false}).gameLogLearningEnabled).toBe(false);
  });

  it('defaults the start player animation on and honours an explicit off', () => {
    expect(normalizeUserPreferences({}).startPlayerAnimation).toBe(true);
    expect(
      normalizeUserPreferences({ startPlayerAnimation: false })
        .startPlayerAnimation,
    ).toBe(false);
  });

  it('preserves card design and defaults legacy or unknown preferences', () => {
    expect(normalizeUserPreferences({ cardDesign: 'densho' }).cardDesign).toBe('densho');
    expect(normalizeUserPreferences(null).cardDesign).toBe('standard');
    expect(normalizeUserPreferences(JSON.parse('{"cardDesign":"unknown"}')).cardDesign).toBe('standard');
  });

  it('reads stored theme and font size when values are valid', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, 'xlarge');

    expect(readStoredThemePreference()).toBe('system');
    expect(readStoredFontSizePreset()).toBe('xlarge');
  });

  it.each(['large', 'xxlarge'] as const)('maps saved %s to extra large', (preset) => {
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, preset);

    expect(readStoredFontSizePreset()).toBe('xlarge');
    expect(normalizeUserPreferences({ fontSize: preset }).fontSize).toBe('xlarge');
  });

  it('offers standard and extra large with 1x and 2x text scales', () => {
    expect(FONT_SIZE_PRESET_ORDER).toEqual(['standard', 'xlarge']);
    expect(FONT_SIZE_PRESETS.standard).toMatchObject({ scale: 1, percent: 100 });
    expect(FONT_SIZE_PRESETS.xlarge).toMatchObject({ scale: 2, percent: 200 });
  });

  it('falls back to defaults when stored values are invalid', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, 'massive');

    expect(readStoredThemePreference()).toBe(DEFAULT_THEME_PREFERENCE);
    expect(readStoredFontSizePreset()).toBe(DEFAULT_FONT_SIZE_PRESET);
  });
});
