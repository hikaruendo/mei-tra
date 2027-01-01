/** 称号を何で数えるか。matches はCOM戦も含む通算、ほかは4人全員が人の対局だけ。 */
export type PlayerTitleMeasure =
  | 'matches'
  | 'humanMatches'
  | 'partnerWins'
  | 'people';

/**
 * アプリが絵を持っている称号。名前、条件の数、並び順、いま取れるかは、DBの titles 表が持つ。
 * 増やすときは、titles に行を足すmigrationと、絵と、ここのkeyを一緒に足す。
 */
export const PLAYER_TITLE_KEYS = [
  'debut',
  'kaomise',
  'hanamichi',
  'tateyakusha',
  'kanban',
  'senryo',
  'manryo',
  'quartet',
  'duo',
  'circle',
] as const;

export type PlayerTitleKey = (typeof PLAYER_TITLE_KEYS)[number];

/** A client must ignore a key it does not know: the server may add more. */
export function isPlayerTitleKey(value: unknown): value is PlayerTitleKey {
  return PLAYER_TITLE_KEYS.some((key) => key === value);
}

/** 称号を画面に出すのに要るもの。 */
export interface PlayerTitleLabel {
  key: PlayerTitleKey;
  name: Record<'ja' | 'en', string>;
}

/** False for no title, and for one this build has no picture for. */
export function isKnownPlayerTitle(
  title: PlayerTitleLabel | null | undefined,
): title is PlayerTitleLabel {
  return isPlayerTitleKey(title?.key);
}

export interface PlayerTitleDto extends PlayerTitleLabel {
  measure: PlayerTitleMeasure;
  target: number;
  /** 条件に向かって数えた数。target を超えない。 */
  progress: number;
  earned: boolean;
  /** 取ったことを、まだ本人の画面で知らせていない。 */
  isNew: boolean;
}

/** GET /api/player-titles。称号を止めているサーバーと、ゲストには404を返す。 */
export interface PlayerTitlesDto {
  worn: PlayerTitleKey | null;
  titles: PlayerTitleDto[];
}

export type PlayerTitleGroup = 'matches' | 'people';

/** 一覧での分け方。対局数でもらう称号と、人との対局でもらう称号。空の組は返さない。 */
export function groupPlayerTitles(
  titles: PlayerTitleDto[],
): { group: PlayerTitleGroup; titles: PlayerTitleDto[] }[] {
  const byMatches = titles.filter(({ measure }) => measure === 'matches');
  const byPeople = titles.filter(({ measure }) => measure !== 'matches');
  return [
    { group: 'matches' as const, titles: byMatches },
    { group: 'people' as const, titles: byPeople },
  ].filter((entry) => entry.titles.length > 0);
}

/** PUT /api/player-titles/worn */
export interface WearPlayerTitleRequestDto {
  title: PlayerTitleKey | null;
}

/** POST /api/player-titles/seen */
export interface SeePlayerTitlesRequestDto {
  titles: PlayerTitleKey[];
}
