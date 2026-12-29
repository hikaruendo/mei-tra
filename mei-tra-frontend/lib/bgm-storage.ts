const KEY = 'meitra.bgm';

/** Null when this browser has no choice yet. */
export function loadBgmEnabled(): boolean | null {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === 'on' ? true : stored === 'off' ? false : null;
  } catch {
    return null;
  }
}

export function storeBgmEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(KEY, enabled ? 'on' : 'off');
  } catch {
    // The choice still holds until the page is closed.
  }
}
