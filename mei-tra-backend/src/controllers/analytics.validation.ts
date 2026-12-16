import { BadRequestException } from '@nestjs/common';
import { ANALYTICS_EVENT_PARAMS } from '@contracts/analytics';
import type {
  AnalyticsEvent,
  AnalyticsEventName,
  AnalyticsEventRequest,
} from '@contracts/analytics';

const CLIENT_ID = /^[-a-zA-Z0-9]{8,64}$/;
const APP_VERSION = /^[-a-zA-Z0-9_.]{1,40}$/;
const TEXT_VALUE = /^[a-z0-9_]{1,40}$/;

function invalid(): never {
  throw new BadRequestException('Invalid analytics event');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function isEventName(value: unknown): value is AnalyticsEventName {
  return (
    typeof value === 'string' &&
    Object.keys(ANALYTICS_EVENT_PARAMS).includes(value)
  );
}

function parseEvent(value: unknown): AnalyticsEvent {
  const v = record(value);
  if (!isEventName(v.name)) invalid();
  const allowed = ANALYTICS_EVENT_PARAMS[v.name];
  const params = v.params === undefined ? {} : record(v.params);
  const names = Object.keys(params);
  if (names.length !== Object.keys(allowed).length) invalid();
  for (const name of names) {
    const rule = allowed[name];
    const param = params[name];
    if (rule === undefined) invalid();
    if (rule === 'text') {
      if (typeof param !== 'string' || !TEXT_VALUE.test(param)) invalid();
    } else if (
      (typeof param !== 'string' && typeof param !== 'boolean') ||
      !rule.includes(param)
    ) {
      invalid();
    }
  }
  return { name: v.name, params } as AnalyticsEvent;
}

export function parseAnalyticsEventRequest(
  value: unknown,
): AnalyticsEventRequest {
  const v = record(value);
  if (
    typeof v.clientId !== 'string' ||
    !CLIENT_ID.test(v.clientId) ||
    !['ios', 'android', 'web'].includes(String(v.platform)) ||
    typeof v.appVersion !== 'string' ||
    !APP_VERSION.test(v.appVersion)
  )
    invalid();
  return {
    clientId: v.clientId,
    platform: v.platform as AnalyticsEventRequest['platform'],
    appVersion: v.appVersion,
    event: parseEvent(v.event),
  };
}
