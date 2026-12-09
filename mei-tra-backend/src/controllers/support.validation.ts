import { BadRequestException } from '@nestjs/common';
import { SUPPORT_AI_CONSENT_VERSION } from '@contracts/support';
import type {
  SupportConversationCursor,
  SupportInboxView,
  SupportSettings,
  SupportStatus,
  SupportSubmission,
} from '@contracts/support';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Invalid support input');
  return value as Record<string, unknown>;
}
export const SUPPORT_UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function parseSupportSubmission(value: unknown): SupportSubmission {
  const v = record(value);
  const c = record(v.context);
  if (
    (v.aiConsentVersion !== undefined &&
      v.aiConsentVersion !== SUPPORT_AI_CONSENT_VERSION) ||
    typeof v.requestId !== 'string' ||
    !SUPPORT_UUID.test(v.requestId) ||
    typeof v.body !== 'string' ||
    !v.body.trim() ||
    v.body.length > 8000 ||
    !['ja', 'en'].includes(String(v.locale)) ||
    !['help', 'room', 'rooms', 'profile', 'unknown'].includes(
      String(c.screen),
    ) ||
    (c.mode !== undefined && c.mode !== 'normal' && c.mode !== 'pro') ||
    (c.version !== undefined &&
      (typeof c.version !== 'string' ||
        !/^[-a-zA-Z0-9_.]{1,40}$/.test(c.version)))
  )
    throw new BadRequestException('Invalid support input');
  return {
    ...(v.aiConsentVersion === undefined
      ? {}
      : { aiConsentVersion: SUPPORT_AI_CONSENT_VERSION }),
    requestId: v.requestId,
    body: v.body,
    locale: v.locale as 'ja' | 'en',
    context: {
      screen: c.screen as string,
      ...(c.mode ? { mode: c.mode } : {}),
      ...(c.version ? { version: c.version } : {}),
    },
  };
}
export function parseSupportCursor(
  value: unknown,
): SupportConversationCursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 220)
    throw new BadRequestException('Invalid cursor');
  let cursor: Record<string, unknown>;
  try {
    cursor = record(JSON.parse(value));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  if (
    typeof cursor.id !== 'string' ||
    !SUPPORT_UUID.test(cursor.id) ||
    typeof cursor.updatedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      cursor.updatedAt,
    ) ||
    !Number.isFinite(Date.parse(cursor.updatedAt))
  )
    throw new BadRequestException('Invalid cursor');
  // Keep the original microsecond precision for PostgreSQL's tuple comparison.
  return { id: cursor.id, updatedAt: cursor.updatedAt };
}
export function parseSupportSettings(value: unknown): SupportSettings {
  const v = record(value);
  if (
    typeof v.paused !== 'boolean' ||
    !['api', 'local'].includes(String(v.provider)) ||
    !['operators', 'pilot', 'all'].includes(String(v.rollout)) ||
    !Array.isArray(v.pilotIds) ||
    v.pilotIds.length > 100 ||
    v.pilotIds.some((id) => typeof id !== 'string' || !SUPPORT_UUID.test(id))
  )
    throw new BadRequestException('Invalid settings');
  return {
    paused: v.paused,
    provider: v.provider as SupportSettings['provider'],
    rollout: v.rollout as SupportSettings['rollout'],
    pilotIds: v.pilotIds as string[],
  };
}

export function parseSupportStatus(value: unknown): SupportStatus {
  const v = record(value);
  if (!['unreviewed', 'planned', 'done'].includes(String(v.status)))
    throw new BadRequestException('Invalid status');
  return v.status as SupportStatus;
}

export function parseSupportInboxView(value: unknown): SupportInboxView {
  if (value === undefined) return 'all';
  if (value !== 'open' && value !== 'all')
    throw new BadRequestException('Invalid inbox view');
  return value;
}
