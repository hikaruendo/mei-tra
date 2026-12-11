import {
  CLIENT_OUTDATED_ERROR_PREFIX,
  GAME_PROTOCOL_AUTH_KEY,
  GAME_PROTOCOL_VERSION,
} from '@contracts/socket';

export const CLIENT_OUTDATED_MESSAGE = `${CLIENT_OUTDATED_ERROR_PREFIX}: アプリを最新版に更新してください / Please update the app`;

/**
 * 古いアプリは部屋のイベントから自分の手札を読むので、版を名乗らない接続は受け付けない。
 * OUTDATED_CLIENT_REJECTION_ENABLED=false のときは、版を確かめずに全部受け付ける。
 */
export function isSupportedClientProtocol(auth: unknown): boolean {
  if (process.env.OUTDATED_CLIENT_REJECTION_ENABLED === 'false') {
    return true;
  }
  if (!auth || typeof auth !== 'object') {
    return false;
  }
  return (
    (auth as Record<string, unknown>)[GAME_PROTOCOL_AUTH_KEY] ===
    GAME_PROTOCOL_VERSION
  );
}
