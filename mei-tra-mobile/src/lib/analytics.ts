import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  AnalyticsAppPlatform,
  AnalyticsEvent,
  AnalyticsEventRequest,
} from '@meitra/contracts/analytics';

import { config } from './config';
import { supabase } from './supabase';

const CLIENT_ID_KEY = 'meitra.analytics.clientId';
const FETCH_TIMEOUT_MS = 3000;

let clientIdPromise: Promise<string> | null = null;

const getClientId = (): Promise<string> => {
  clientIdPromise ??= (async () => {
    const stored = await AsyncStorage.getItem(CLIENT_ID_KEY);
    if (stored?.trim()) return stored;
    const clientId = Crypto.randomUUID();
    await AsyncStorage.setItem(CLIENT_ID_KEY, clientId);
    return clientId;
  })().catch((error: unknown) => {
    clientIdPromise = null;
    throw error;
  });
  return clientIdPromise;
};

const appPlatform = (): AnalyticsAppPlatform =>
  Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';

const PENDING_KEY = 'meitra.analytics.pending';
const MAX_PENDING = 5;

const readPending = async (): Promise<AnalyticsEvent[]> => {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? '[]');
    return Array.isArray(parsed) ? (parsed as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
};

const postEvent = async (
  event: AnalyticsEvent,
  token: string,
  signal: AbortSignal,
): Promise<void> => {
  const body: AnalyticsEventRequest = {
    clientId: await getClientId(),
    platform: appPlatform(),
    appVersion: Constants.expoConfig?.version ?? '0.0.0',
    event: { name: event.name, params: event.params ?? {} } as AnalyticsEvent,
  };
  await fetch(`${config.backendUrl}/api/analytics/events`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });
};

const sendNow = async (event: AnalyticsEvent): Promise<void> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const pending = await readPending();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      await AsyncStorage.setItem(
        PENDING_KEY,
        JSON.stringify([...pending, event].slice(-MAX_PENDING)),
      );
      return;
    }
    if (pending.length > 0) {
      await AsyncStorage.removeItem(PENDING_KEY);
      for (const held of pending) await postEvent(held, token, controller.signal);
    }
    await postEvent(event, token, controller.signal);
  } catch {
    // The event is dropped; the game goes on.
  } finally {
    clearTimeout(timeout);
  }
};

let queue: Promise<void> = Promise.resolve();

/**
 * Sends one event to the backend, which forwards it to GA4. Analytics must never
 * break the app, so every failure is swallowed and the caller does not await it.
 * An event with no session yet (an email sign-up waiting for confirmation) is
 * kept and sent before the next event that has one. Events go one at a time, so
 * two sends never read the same held events and send them twice.
 */
export function trackEvent(event: AnalyticsEvent): Promise<void> {
  queue = queue.then(() => sendNow(event));
  return queue;
}

export function resetAnalyticsClientIdForTests(): void {
  clientIdPromise = null;
}
