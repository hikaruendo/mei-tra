import { COM_STRENGTHS, type ComStrength } from '@contracts/room';

/** The つよい COM plays only while the server switch COM_SEARCH_ENABLED is 'true'. */
export function isComSearchEnabled(): boolean {
  return process.env.COM_SEARCH_ENABLED === 'true';
}

/** The strengths a new room can be created with. */
export function availableComStrengths(): ComStrength[] {
  return isComSearchEnabled() ? [...COM_STRENGTHS] : ['normal'];
}

/** The strength the room's COMs actually play at now, whatever the room was created with. */
export function comStrengthInPlay(
  stored: ComStrength | undefined,
): ComStrength {
  return stored === 'strong' && isComSearchEnabled() ? 'strong' : 'normal';
}
