'use client';

import { useAuth } from '@/hooks/useAuth';
import { AuthModal } from '@/components/auth/AuthModal';
import { UpgradeAccountForm } from '@/components/auth/UpgradeAccountForm';
import { ProfileEditForm } from '@/components/profile/ProfileEditForm';
import { ProfileRecentMatchesSection } from '@/components/profile/ProfileRecentMatchesSection';
import { PlayerTitlesSection } from '@/components/titles/PlayerTitlesSection';
import { Navigation } from '@/components/layout/Navigation';
import { useEffect, useState } from 'react';
import { UserProfile } from '@/types/user.types';
import { supabase } from '@/lib/supabase';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmModal } from '@/components/shared/ConfirmModal';
import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/i18n/routing';
import styles from './ProfilePage.module.scss';

export function ProfilePage() {
  const { user, loading, getAccessToken, refreshUserProfile } = useAuth();
  const t = useTranslations('profile');
  const authT = useTranslations('auth');
  const locale = useLocale();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const searchParams = useSearchParams();
  const router = useRouter();
  const showGameLogSettings = searchParams.get('settings') === 'game-log';
  const [editingFromProfile, setIsEditing] = useState(false);
  const isEditing = editingFromProfile || showGameLogSettings;
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(user?.profile || null);
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [showPasswordResetConfirm, setShowPasswordResetConfirm] = useState(false);
  const [passwordResetMessage, setPasswordResetMessage] = useState<string | null>(null);
  const [passwordResetError, setPasswordResetError] = useState<string | null>(null);
  // An upgrade that needs no email confirmation clears isAnonymous while the
  // request is still in flight. Latch the section open so the form survives to
  // render its own result instead of being swapped out mid-submit.
  const [showUpgradeSection, setShowUpgradeSection] = useState(false);
  const localePrefix = locale === 'en' ? '/en' : '';

  useEffect(() => {
    if (!user?.id) {
      setCurrentProfile(null);
      return;
    }

    if (!isEditing) {
      setCurrentProfile(user.profile ?? null);
    }
  }, [isEditing, user?.id, user?.profile]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    void refreshUserProfile();
  }, [refreshUserProfile, user?.id]);

  useEffect(() => {
    if (user?.isAnonymous) {
      setShowUpgradeSection(true);
    }
  }, [user?.isAnonymous]);

  if (loading) {
    return (
      <>
        <Navigation />
        <div className={styles.loadingContainer}>
          <div className={styles.loadingContent}>
            <div className={styles.loadingSpinner}></div>
            <span className={styles.loadingText}>{t('loading')}</span>
          </div>
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Navigation />
        <div className={styles.noAuthContainer}>
          <div className={styles.noAuthContent}>
            <div>
              <h2 className={styles.noAuthTitle}>{t('title')}</h2>
            <p className={styles.noAuthDescription}>
              {t('loginRequired')}
            </p>
          </div>
          <div className={styles.noAuthButtonContainer}>
            <button
              onClick={() => setShowAuthModal(true)}
              className={styles.loginButton}
            >
              {t('loginButton')}
            </button>
          </div>
            <AuthModal
              isOpen={showAuthModal}
              onClose={() => setShowAuthModal(false)}
            />
          </div>
        </div>
      </>
    );
  }

  const profile = currentProfile || user.profile;
  const winRate = profile?.gamesPlayed ? (profile.gamesWon / profile.gamesPlayed * 100).toFixed(1) : '0.0';
  const isGuest = Boolean(user.isAnonymous);

  const closeEdit = () => {
    setIsEditing(false);
    if (showGameLogSettings) router.replace('/profile', { scroll: false });
  };

  const handleEditSave = (updatedProfile: UserProfile) => {
    setCurrentProfile(updatedProfile);
    closeEdit();
  };

  const sendPasswordReset = async () => {
    setPasswordResetMessage(null);
    setPasswordResetError(null);

    if (!user.email) {
      setPasswordResetError(t('passwordResetEmailMissing'));
      return;
    }

    setIsSendingPasswordReset(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}${localePrefix}/auth/reset-password`,
      });

      if (error) {
        console.error('Password reset request error:', error);
        setPasswordResetError(t('passwordResetSendFailed'));
      } else {
        setPasswordResetMessage(t('passwordResetLinkSent'));
      }
    } catch (error) {
      console.error('Unexpected password reset request error:', error);
      setPasswordResetError(t('passwordResetSendFailed'));
    } finally {
      setIsSendingPasswordReset(false);
    }
  };

  const handlePasswordResetClick = () => {
    setPasswordResetMessage(null);
    setPasswordResetError(null);

    if (!user.email) {
      setPasswordResetError(t('passwordResetEmailMissing'));
      return;
    }

    setShowPasswordResetConfirm(true);
  };

  const handlePasswordResetConfirm = () => {
    setShowPasswordResetConfirm(false);
    void sendPasswordReset();
  };

  const handlePasswordResetCancel = () => {
    setShowPasswordResetConfirm(false);
  };

  if (isEditing && profile) {
    return (
      <>
        <Navigation />
        <div className={styles.container}>
          <div className={styles.mainContainer}>
          <div className={styles.profileCard}>
            <div className={styles.profileHeader}>
              <h1 className={styles.editTitle}>{t('edit')}</h1>
            </div>
            <ProfileEditForm
              profile={profile}
              onSave={handleEditSave}
              onCancel={closeEdit}
              focusGameLogLearning={showGameLogSettings}
            />
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
      <Navigation />
      <div className={styles.container}>
      <div className={styles.mainContainer}>
        <div className={styles.profileCard}>
          {/* Profile Header */}
          <div className={styles.profileHeader}>
            <div className={styles.profileHeaderContent}>
              <div className={styles.avatarContainer}>
                {profile?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatarUrl}
                    alt={t('profileImage')}
                    className={styles.avatarImage}
                  />
                ) : (
                  <div className={styles.avatar}>
                    <span className={styles.avatarText}>
                      {profile?.displayName?.charAt(0).toUpperCase() || user.email?.charAt(0).toUpperCase() || '?'}
                    </span>
                  </div>
                )}
              </div>
              <div className={styles.profileInfo}>
                <h1 className={styles.profileName} title={profile?.displayName || user?.email || 'User'}>
                  {profile?.displayName || user?.email || 'User'}
                </h1>
                <p className={styles.profileEmail} title={isGuest ? t('guestAccountLabel') : user.email ?? undefined}>
                  {isGuest ? t('guestAccountLabel') : user.email}
                </p>
              </div>
              <div className={styles.headerActions}>
                <button
                  onClick={() => setIsEditing(true)}
                  className={styles.editButton}
                >
                  {t('editButton')}
                </button>
              </div>
            </div>
          </div>

          {/* Profile Content */}
          <div className={styles.profileContent}>
            {profile ? (
              <div className={styles.statsGrid}>
                {/* Games Played */}
                <div className={styles.statCard}>
                  <div className={styles.statValue}>
                    {profile.gamesPlayed}
                  </div>
                  <div className={styles.statLabel}>{t('gamesPlayed')}</div>
                </div>

                {/* Games Won */}
                <div className={styles.statCard}>
                  <div className={styles.statValue}>
                    {profile.gamesWon}
                  </div>
                  <div className={styles.statLabel}>{t('wins')}</div>
                </div>

                {/* Win Rate */}
                <div className={styles.statCard}>
                  <div className={styles.statValue}>
                    {winRate}%
                  </div>
                  <div className={styles.statLabel}>{t('winRate')}</div>
                </div>

                {/* Total Score */}
                <div className={styles.statCard}>
                  <div className={styles.statValue}>
                    {profile.totalScore}
                  </div>
                  <div className={styles.statLabel}>{t('totalScore')}</div>
                </div>
              </div>
            ) : (
              <div className={styles.noProfileText}>
                {t('loadingProfile')}
              </div>
            )}

            {profile && <p className={styles.statsExplanation}>{t('statsExplanation')}</p>}

            {!isGuest && (
              <div className={styles.titlesSection}>
                <PlayerTitlesSection />
              </div>
            )}

            {/* Account Information */}
            <div className={styles.accountSection}>
              <h3 className={styles.sectionTitle}>
                {t('accountInfo')}
              </h3>
              <div className={styles.accountInfo}>
                {profile && (
                  <>
                    <div className={styles.accountRow}>
                      <span className={styles.accountLabel}>{t('joinDate')}</span>
                      <span className={styles.accountValue}>
                        {new Date(profile.createdAt).toLocaleDateString('ja-JP')}
                      </span>
                    </div>
                    <div className={styles.accountRow}>
                      <span className={styles.accountLabel}>{t('lastLogin')}</span>
                      <span className={styles.accountValue}>
                        {new Date(profile.lastSeenAt).toLocaleDateString('ja-JP')}
                      </span>
                    </div>
                  </>
                )}
                <div className={styles.accountRow}>
                  <span className={styles.accountLabel}>{t('emailAddress')}</span>
                  <span className={styles.accountValue}>
                    {isGuest ? t('guestAccountLabel') : user.email}
                  </span>
                </div>
              </div>
              {showUpgradeSection ? (
                <div className={styles.accountActions}>
                  <h4 className={styles.sectionTitle}>{authT('upgrade.title')}</h4>
                  <UpgradeAccountForm />
                </div>
              ) : (
                <div className={styles.accountActions}>
                  <button
                    type="button"
                    onClick={handlePasswordResetClick}
                    disabled={isSendingPasswordReset || !user.email}
                    className={styles.accountActionButton}
                  >
                    {isSendingPasswordReset ? t('passwordResetSending') : t('passwordResetAction')}
                  </button>
                  {passwordResetMessage && (
                    <p className={styles.accountSuccess} role="status">
                      {passwordResetMessage}
                    </p>
                  )}
                  {passwordResetError && (
                    <p className={styles.accountError} role="alert">
                      {passwordResetError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <ProfileRecentMatchesSection
              userId={user.id}
              getAccessToken={getAccessToken}
            />
          </div>
        </div>
      </div>
    </div>
      <ConfirmModal
        isOpen={showPasswordResetConfirm}
        title={t('passwordResetConfirmTitle')}
        message={t('passwordResetConfirmMessage', { email: user.email ?? '' })}
        onConfirm={handlePasswordResetConfirm}
        onCancel={handlePasswordResetCancel}
        confirmText={t('passwordResetAction')}
        cancelText={t('cancel')}
      />
    </>
  );
}
