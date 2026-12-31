/** 称号を何で数えるか。matches はCOM戦も含む通算、ほかは4人全員が人の対局だけ。 */
export type PlayerTitleMeasure =
  | 'matches'
  | 'humanMatches'
  | 'partnerWins'
  | 'people';

interface PlayerTitleDefinition {
  key: string;
  measure: PlayerTitleMeasure;
  target: number;
}

/** 称号と条件の数。画面の並び順でもある。名前と条件の文は各アプリの翻訳が持つ。 */
export const PLAYER_TITLES = [
  { key: 'debut', measure: 'matches', target: 1 },
  { key: 'kaomise', measure: 'matches', target: 10 },
  { key: 'hanamichi', measure: 'matches', target: 50 },
  { key: 'tateyakusha', measure: 'matches', target: 200 },
  { key: 'kanban', measure: 'matches', target: 500 },
  { key: 'senryo', measure: 'matches', target: 1_000 },
  { key: 'manryo', measure: 'matches', target: 10_000 },
  { key: 'quartet', measure: 'humanMatches', target: 1 },
  { key: 'duo', measure: 'partnerWins', target: 10 },
  { key: 'circle', measure: 'people', target: 10 },
] as const satisfies readonly PlayerTitleDefinition[];

export type PlayerTitleKey = (typeof PLAYER_TITLES)[number]['key'];

/** A client must ignore a key it does not know: the server may add more. */
export function isPlayerTitleKey(value: unknown): value is PlayerTitleKey {
  return PLAYER_TITLES.some(({ key }) => key === value);
}

/** 名前以外の文（条件、あといくつ）は、何で数える称号かで決まる。 */
export function playerTitleMeasure(key: PlayerTitleKey): PlayerTitleMeasure {
  return PLAYER_TITLES.find((title) => title.key === key)!.measure;
}

export interface PlayerTitleDto {
  key: PlayerTitleKey;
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

/** PUT /api/player-titles/worn */
export interface WearPlayerTitleRequestDto {
  title: PlayerTitleKey | null;
}

/** POST /api/player-titles/seen */
export interface SeePlayerTitlesRequestDto {
  titles: PlayerTitleKey[];
}
