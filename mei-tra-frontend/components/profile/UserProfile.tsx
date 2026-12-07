'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { AuthModal } from '@/components/auth/AuthModal';
import { ConfirmModal } from '@/components/shared/ConfirmModal';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { UserIcon } from '@/components/icons/UIIcons';
import { SupportAdminLink } from '@/components/support/SupportAdminLink';
import styles from './UserProfile.module.scss';

interface UserProfileProps {
  variant?: 'default' | 'compact';
  isGameInProgress?: boolean;
}

export function UserProfile({ variant = 'default', isGameInProgress = false }: UserProfileProps) {
  const { user, signOut, loading } = useAuth();
  const router = useRouter();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showGuestSignOutConfirm, setShowGuestSignOutConfirm] = useState(false);
  const [isCompactMenuOpen, setIsCompactMenuOpen] = useState(false);
  const compactMenuRef = useRef<HTMLDivElement | null>(null);
  const t = useTranslations('profile');
  const isCompact = variant === 'compact';

  const isGuest = Boolean(user?.isAnonymous);
  const displayName = user?.profile?.displayName || user?.email || t('guestUser');
  const secondaryEmail = user?.email && user.profile?.displayName && user.profile.displayName !== user.email
    ? user.email
    : null;
  const unavailableDuringGameMessage = t('unavailableDuringGame');

  useEffect(() => {
    if (!isCompact || !isCompactMenuOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!compactMenuRef.current?.contains(event.target as Node)) {
        setIsCompactMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCompactMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCompact, isCompactMenuOpen]);

  const closeCompactMenu = () => {
    setIsCompactMenuOpen(false);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      const { error } = await signOut();
      if (error) {
        console.error('Sign out error:', error);
        return;
      }
      router.replace('/');
    } catch (error) {
      console.error('Sign out error:', error);
    } finally {
      setIsSigningOut(false);
    }
  };

  // A guest account is unreachable after sign-out, so confirm before losing it.
  const requestSignOut = () => {
    if (isGuest) {
      setShowGuestSignOutConfirm(true);
      return;
    }

    void handleSignOut();
  };

  const guestSignOutConfirmModal = (
    <ConfirmModal
      isOpen={showGuestSignOutConfirm}
      title={t('guestSignOutTitle')}
      message={t('guestSignOutMessage')}
      onConfirm={() => {
        setShowGuestSignOutConfirm(false);
        void handleSignOut();
      }}
      onCancel={() => setShowGuestSignOutConfirm(false)}
      confirmText={t('logout')}
    />
  );

  const renderAvatar = (className: string, placeholderClassName: string) => {
    if (user?.profile?.avatarUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.profile.avatarUrl}
          alt={t('profileImage')}
          className={className}
        />
      );
    }

    return (
      <div className={placeholderClassName}>
        {displayName.charAt(0).toUpperCase() || '?'}
      </div>
    );
  };

  const compactSummaryContent = (
    <>
      <span className={styles.compactDisplayName} title={displayName}>{displayName}</span>
      {isGuest ? (
        <span className={styles.compactMeta}>{t('guestBadge')}</span>
      ) : secondaryEmail ? (
        <span className={styles.compactMeta}>{secondaryEmail}</span>
      ) : null}
    </>
  );

  const profileEditContent = (
    <>
      <div className={styles.avatarContainer}>
        {renderAvatar(styles.avatar, styles.avatarPlaceholder)}
      </div>
      <div className={styles.userInfo}>
        <span className={styles.displayName} title={displayName}>
          {displayName}
          {isGuest && <span className={styles.guestBadge}>{t('guestBadge')}</span>}
        </span>
        <span className={styles.profileEditHint}>
          {t('profileLink')}
        </span>
      </div>
    </>
  );

  if (loading) {
    if (isCompact) {
      return (
        <div className={styles.compactStatus} aria-label={t('loading')} title={t('loading')}>
          <div className={styles.loadingSpinner}></div>
        </div>
      );
    }

    return (
      <div className={styles.loadingContainer}>
        <div className={styles.loadingSpinner}></div>
        <span className={styles.loadingText}>{t('loading')}</span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {isCompact ? (
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className={styles.compactTrigger}
            aria-label={t('loginButton')}
            title={t('loginButton')}
          >
            <UserIcon size="1.2rem" />
            <span className={styles.srOnly}>{t('loginButton')}</span>
          </button>
        ) : (
          <button
            onClick={() => setShowAuthModal(true)}
            className={styles.loginButton}
          >
            {t('loginButton')}
          </button>
        )}
        <AuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
        />
      </>
    );
  }

  if (isCompact) {
    return (
      <div className={styles.compactMenu} ref={compactMenuRef}>
        <button
          type="button"
          className={`${styles.compactTrigger} ${isCompactMenuOpen ? styles.compactTriggerOpen : ''}`}
          onClick={() => setIsCompactMenuOpen((prev) => !prev)}
          aria-expanded={isCompactMenuOpen}
          aria-haspopup="menu"
          aria-label={`${t('title')}: ${displayName}`}
          title={displayName}
        >
          {renderAvatar(styles.avatar, styles.avatarPlaceholder)}
          <span className={styles.srOnly}>{t('title')}</span>
        </button>

        {isCompactMenuOpen && (
          <div className={styles.compactPopover} role="menu" aria-label={t('accountInfo')}>
            {isGameInProgress ? (
              <span
                className={`${styles.compactSummary} ${styles.disabledProfileAction}`}
                aria-disabled="true"
                title={unavailableDuringGameMessage}
              >
                {compactSummaryContent}
              </span>
            ) : (
              <Link href="/profile" className={styles.compactSummary} onClick={closeCompactMenu} role="menuitem">
                {compactSummaryContent}
              </Link>
            )}
            <div className={styles.compactActions}>
              {isGameInProgress ? (
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.compactActionButton} ${styles.disabledProfileAction}`}
                  disabled
                  title={unavailableDuringGameMessage}
                >
                  {t('profileLink')}
                </button>
              ) : (
                <Link href="/profile" className={styles.compactActionLink} onClick={closeCompactMenu} role="menuitem">
                  {t('profileLink')}
                </Link>
              )}
              {!isGameInProgress && (
                <SupportAdminLink
                  className={styles.compactActionLink}
                  onClick={closeCompactMenu}
                  role="menuitem"
                />
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeCompactMenu();
                  requestSignOut();
                }}
                disabled={isSigningOut || isGameInProgress}
                className={styles.compactActionButton}
                title={isGameInProgress ? unavailableDuringGameMessage : undefined}
              >
                {isSigningOut ? t('loggingOut') : t('logout')}
              </button>
            </div>
          </div>
        )}
        {guestSignOutConfirmModal}
      </div>
    );
  }

  return (
    <div className={styles.userContainer}>
      {isGameInProgress ? (
        <button
          type="button"
          className={`${styles.profileEditLink} ${styles.disabledProfileAction}`}
          disabled
          title={unavailableDuringGameMessage}
        >
          {profileEditContent}
        </button>
      ) : (
        <Link href="/profile" className={styles.profileEditLink}>
          {profileEditContent}
        </Link>
      )}

      {!isGameInProgress && <SupportAdminLink className={styles.operatorLink} />}

      <button
        onClick={requestSignOut}
        disabled={isSigningOut || isGameInProgress}
        className={styles.signOutButton}
        title={isGameInProgress ? unavailableDuringGameMessage : undefined}
      >
        {isSigningOut ? t('loggingOut') : t('logout')}
      </button>
      {guestSignOutConfirmModal}
    </div>
  );
}
