import type { ComPersonalityName } from '@meitra/contracts/game';

import en from '@/i18n/en.json';
import ja from '@/i18n/ja.json';
import { comPersonalityLabel } from '@/lib/com-personality';

describe('comPersonalityLabel', () => {
  it('names and explains the personality of a COM', () => {
    expect([ja.comPersonality.bold, en.comPersonality.bold]).toContainEqual(
      comPersonalityLabel({ isCOM: true, comPersonality: 'bold' }),
    );
  });

  it.each([
    ['a person who took the seat back', { isCOM: false, comPersonality: 'bold' as const }],
    ['a COM without a personality', { isCOM: true }],
    ['an unknown personality', { isCOM: true, comPersonality: 'sleepy' as ComPersonalityName }],
  ])('is null for %s', (_, player) => {
    expect(comPersonalityLabel(player)).toBeNull();
  });
});
