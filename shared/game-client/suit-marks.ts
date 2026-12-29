export type SuitMarkColor = 'red' | 'black';

export interface SuitMarkPart {
  text: string;
  /** null は、マーク以外の文字。 */
  color: SuitMarkColor | null;
}

/** 文を、スートのマークとそれ以外に分ける。 */
export function splitSuitMarks(text: string): SuitMarkPart[] {
  return text
    .split(/([♠♥♦♣])/)
    .filter(Boolean)
    .map((part) => ({
      text: part,
      color: /^[♥♦]$/.test(part) ? 'red' : /^[♠♣]$/.test(part) ? 'black' : null,
    }));
}
