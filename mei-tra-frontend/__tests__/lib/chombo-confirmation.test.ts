import { CHOMBO_CONFIRMATION_DELAY_MS, CHOMBO_CUE_DELAY_MS, CHOMBO_FILL_DURATION_MS, chomboConfirmationKey, createChomboAnnouncement } from '@meitra/game-client/chombo-confirmation';
import type { RoundSettlement } from '@contracts/game';

const settlement: RoundSettlement = { roundNumber: 1, kind: 'chombo-correct', awardedTeam: 0, pointsAwarded: 5, scorePending: true };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('加点待ちの指摘にだけ、対局とラウンドを含むキーを付ける', () => {
  expect(chomboConfirmationKey('match', 'round-end', settlement)).toBe('match:1:chombo-correct');
  expect(chomboConfirmationKey('match', 'play', settlement)).toBeNull();
  expect(chomboConfirmationKey('match', 'round-end', { ...settlement, scorePending: false })).toBeNull();
  expect(chomboConfirmationKey('match', 'round-end', { ...settlement, kind: 'failed-open' })).toBeNull();
});
it('指摘の合図→フィルイン→最後の打撃音で判定を表示する', () => {
  const play = jest.fn(); const change = jest.fn(); const announcement = createChomboAnnouncement();
  const cancel = announcement.present('round1', play, change);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'claim' });
  cancel();
  announcement.present('round1', play, change);
  jest.advanceTimersByTime(CHOMBO_CUE_DELAY_MS - 1);
  expect(play).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(play).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(CHOMBO_FILL_DURATION_MS - 1);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'claim' });
  jest.advanceTimersByTime(1);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'ruling' });
});
it('先行モーダルが閉じ終わるまでは演出と音を開始しない', () => {
  const play = jest.fn(); const change = jest.fn(); const announcement = createChomboAnnouncement();
  announcement.present('round', play, change, true);
  jest.runAllTimers();
  expect(play).not.toHaveBeenCalled();
  expect(change).toHaveBeenLastCalledWith({ key: null, phase: 'idle' });
  announcement.present('round', play, change, false);
  jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS);
  expect(play).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenLastCalledWith({ key: 'round', phase: 'ruling' });
});
it('音が鳴る前に退出したら、音も判定もキャンセルする', () => {
  const play = jest.fn(); const change = jest.fn(); const announcement = createChomboAnnouncement();
  announcement.present('round1', play, change)();
  announcement.present(null, play, change);
  jest.runAllTimers();
  expect(play).not.toHaveBeenCalled();
  expect(change).toHaveBeenLastCalledWith({ key: null, phase: 'idle' });
});
it('フィルイン中の再同期で音を重ねず、判定の時間も延長しない', () => {
  const play = jest.fn(); const change = jest.fn(); const announcement = createChomboAnnouncement();
  const cancel = announcement.present('round1', play, change);
  jest.advanceTimersByTime(CHOMBO_CUE_DELAY_MS + 100);
  cancel();
  announcement.present('round1', play, change);
  jest.advanceTimersByTime(CHOMBO_FILL_DURATION_MS - 101);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'claim' });
  jest.advanceTimersByTime(1);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'ruling' });
  announcement.present('round1', play, change);
  expect(change).toHaveBeenLastCalledWith({ key: 'round1', phase: 'ruling' });
  expect(play).toHaveBeenCalledTimes(1);
});
it('音の再生失敗でも判定を表示する', () => {
  const change = jest.fn();
  createChomboAnnouncement().present('round', () => { throw new Error('audio unavailable'); }, change);
  jest.runAllTimers();
  expect(change).toHaveBeenLastCalledWith({ key: 'round', phase: 'ruling' });
});

it('指摘の合図を1秒以内に消さず、読める間を確保する', () => {
  const change = jest.fn();
  createChomboAnnouncement().present('round', jest.fn(), change);
  jest.advanceTimersByTime(1000);
  expect(change).toHaveBeenLastCalledWith({ key: 'round', phase: 'claim' });
  jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS - 1000);
  expect(change).toHaveBeenLastCalledWith({ key: 'round', phase: 'ruling' });
});
