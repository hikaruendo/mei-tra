export type GameModalName = 'options' | 'chat' | 'history' | 'chombo' | 'ruling';
export type GameModalVisibility = Partial<Record<GameModalName, boolean>>;
