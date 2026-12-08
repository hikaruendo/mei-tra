export interface IGameArchiveAlerts {
  notify(kind: 'delayed' | 'recovered', matchId: string): Promise<void>;
}
