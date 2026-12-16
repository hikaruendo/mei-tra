type GtagParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    gtag?: (command: string, target: string | GtagParams, params?: GtagParams) => void;
  }
}

export const INTERNAL_TRAFFIC_KEY = 'meitra:internal-traffic';
export const OAUTH_LOGIN_COOKIE = 'meitra_oauth_login';

export type AnalyticsEvent =
  | { name: 'sign_up'; params: { method: 'email' | 'upgrade' } }
  | { name: 'login'; params: { method: 'email' | 'guest' | 'google' } }
  | { name: 'room_create'; params: { game_mode: string; com_strength: string } }
  | { name: 'room_join'; params?: undefined }
  | { name: 'game_start'; params: { spectator: boolean } }
  | { name: 'game_finish'; params: { result: string } };

const GTAG_WAIT_MS = 500;
const GTAG_WAIT_TRIES = 10;

export function trackEvent(event: AnalyticsEvent, triesLeft = GTAG_WAIT_TRIES): void {
  if (typeof window === 'undefined' || !process.env.NEXT_PUBLIC_GA_ID) return;
  if (typeof window.gtag === 'function') {
    window.gtag('event', event.name, event.params ?? {});
    return;
  }
  // layout.tsx は GA4 の初期化を afterInteractive で読むので、ページを開いた直後のイベントは
  // trackEvent は window.gtag ができるまで待ってから送る。
  if (triesLeft > 0) {
    window.setTimeout(() => trackEvent(event, triesLeft - 1), GTAG_WAIT_MS);
  }
}

// auth/callback は Google ログインに成功すると、この Cookie を付けてリダイレクトする。
export function trackPendingOAuthLogin(): void {
  if (typeof document === 'undefined') return;
  const found = document.cookie
    .split('; ')
    .some((entry) => entry === `${OAUTH_LOGIN_COOKIE}=google`);
  if (!found) return;
  document.cookie = `${OAUTH_LOGIN_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  trackEvent({ name: 'login', params: { method: 'google' } });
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
