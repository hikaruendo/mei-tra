import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileEditForm } from '@/components/profile/ProfileEditForm';
import type { UserProfile } from '@/types/user.types';

const updateMock = jest.fn();
const refreshMock = jest.fn();
let mockIsGuest = true;
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({
  user: { id: 'viewer', isAnonymous: mockIsGuest },
  getAccessToken: async () => 'test-token',
  refreshUserProfile: refreshMock,
}) }));
jest.mock('@/app/socket', () => ({ getExistingSocket: () => null }));
jest.mock('@/lib/api/user-profile', () => ({
  updateUserProfileViaApi: (...args: unknown[]) => updateMock(...args),
}));
jest.mock('@/lib/utils/profileUtils', () => ({ clearPlayerProfileCache: jest.fn() }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const profile: UserProfile = {
  id: 'viewer', username: 'viewer', displayName: 'Viewer',
  createdAt: new Date(), updatedAt: new Date(), lastSeenAt: new Date(),
  gamesPlayed: 0, gamesWon: 0, totalScore: 0,
  preferences: { gameLogLearningEnabled: true, notifications: true, sound: false, theme: 'dark', fontSize: 'large', startPlayerAnimation: false, handSortDirection: 'strong-right' },
};

beforeEach(() => { jest.clearAllMocks(); mockIsGuest = true; });

it('saves the chosen design with the existing settings and restores it on reopen', async () => {
  const updated = { ...profile, preferences: { ...profile.preferences, cardDesign: 'densho' as const } };
  updateMock.mockResolvedValue(updated);
  const onSave = jest.fn();
  const { rerender } = render(<ProfileEditForm profile={profile} onSave={onSave} onCancel={jest.fn()} />);
  fireEvent.click(screen.getByRole('radio', { name: 'cardDesign_densho' }));
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(updated));
  expect(updateMock).toHaveBeenCalledWith('viewer', 'test-token', expect.objectContaining({ preferences: { ...updated.preferences, theme: undefined, fontSize: undefined } }));
  expect(refreshMock).toHaveBeenCalledTimes(1);
  rerender(<ProfileEditForm key="reopened" profile={updated} onSave={onSave} onCancel={jest.fn()} />);
  expect(screen.getByRole('radio', { name: 'cardDesign_densho' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'cardDesign_standard' }));
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(updateMock).toHaveBeenLastCalledWith('viewer', 'test-token', expect.objectContaining({ preferences: { ...profile.preferences, theme: undefined, fontSize: undefined, cardDesign: 'standard' } })));
});

it('keeps failed and cancelled edits out of the saved profile', async () => {
  updateMock.mockRejectedValue(new Error('Save failed'));
  const onSave = jest.fn();
  const onCancel = jest.fn();
  render(<ProfileEditForm profile={profile} onSave={onSave} onCancel={onCancel} />);
  fireEvent.click(screen.getByRole('radio', { name: 'cardDesign_densho' }));
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await screen.findByText('Save failed');
  expect(onSave).not.toHaveBeenCalled();
  expect(refreshMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(profile.preferences.cardDesign).toBeUndefined();
});

it('saves and restores hand order without losing the other profile settings', async () => {
  const updated = { ...profile, preferences: { ...profile.preferences, cardDesign: 'standard' as const, handSortDirection: 'strong-left' as const } };
  updateMock.mockResolvedValue(updated);
  const onSave = jest.fn();
  const { rerender } = render(<ProfileEditForm profile={profile} onSave={onSave} onCancel={jest.fn()} />);
  expect(screen.getByRole('radio', { name: 'handSortDirection_strong-right' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'handSortDirection_strong-left' }));
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(updated));
  expect(updateMock).toHaveBeenCalledWith('viewer', 'test-token', expect.objectContaining({ preferences: { ...updated.preferences, theme: undefined, fontSize: undefined } }));
  rerender(<ProfileEditForm key="reopen-sort" profile={updated} onSave={onSave} onCancel={jest.fn()} />);
  expect(screen.getByRole('radio', { name: 'handSortDirection_strong-left' })).toBeChecked();
});

it('登録済みアカウントはゲーム設定からデフォルト点数を保存できる', async () => {
  mockIsGuest = false; updateMock.mockResolvedValue(profile);
  render(<ProfileEditForm profile={profile} onSave={jest.fn()} onCancel={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('defaultVictoryPoints'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(updateMock).toHaveBeenCalledWith('viewer', 'test-token', expect.objectContaining({ preferences: expect.objectContaining({ defaultPointsToWin: 20 }) })));
});
it('ゲストは点数の設定を送信せず、ほかのプロフィールは更新できる', async () => {
  updateMock.mockResolvedValue(profile);
  render(<ProfileEditForm profile={profile} onSave={jest.fn()} onCancel={jest.fn()} />);
  expect(screen.queryByLabelText('defaultVictoryPoints')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(updateMock).toHaveBeenCalled());
  expect(JSON.parse(JSON.stringify(updateMock.mock.calls[0][2])).preferences).not.toHaveProperty('defaultPointsToWin');
});
it('この画面に無いテーマと文字サイズは送らない', async () => {
  updateMock.mockResolvedValue(profile);
  render(<ProfileEditForm profile={profile} onSave={jest.fn()} onCancel={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'save' }));
  await waitFor(() => expect(updateMock).toHaveBeenCalled());
  const { preferences } = JSON.parse(JSON.stringify(updateMock.mock.calls[0][2]));
  expect(preferences).not.toHaveProperty('theme');
  expect(preferences).not.toHaveProperty('fontSize');
});
