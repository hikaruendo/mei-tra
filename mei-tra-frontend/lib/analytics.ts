type GtagParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    gtag?: (command: string, target: string | GtagParams, params?: GtagParams) => void;
  }
}

export const INTERNAL_TRAFFIC_KEY = 'meitra:internal-traffic';

export type AnalyticsEvent =
  | { name: 'sign_up'; params: { method: 'email' | 'upgrade' } }
  | { name: 'login'; params: { method: 'email' | 'guest' } }
  | { name: 'room_create'; params: { game_mode: string; com_strength: string } }
  | { name: 'room_join'; params?: undefined }
  | { name: 'game_start'; params: { spectator: boolean } }
  | { name: 'game_finish'; params: { result: string } };

export function trackEvent(event: AnalyticsEvent): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  window.gtag('event', event.name, event.params ?? {});
}

// 運営の画面を開けたブラウザを、以後ずっと GA4 の内部トラフィックとして送る。
// layout.tsx の GA4 初期化がこの印を読み、traffic_type=internal を付ける。
export function markInternalTraffic(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTERNAL_TRAFFIC_KEY, '1');
  } catch {
    // localStorage が使えないブラウザでは、下の gtag('set') がこのページ表示の間だけ印を付ける。
  }
  window.gtag?.('set', { traffic_type: 'internal' });
}
