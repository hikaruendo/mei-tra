'use client';

import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/useAuth';
import { AuthModal } from '@/components/auth/AuthModal';
import { useState, useEffect } from 'react';
import { Link } from '@/i18n/routing';
import styles from './ProtectedRoute.module.scss';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAuth?: boolean;
  fallback?: React.ReactNode;
}

export function ProtectedRoute({
  children,
  requireAuth = true,
  fallback
}: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const t = useTranslations('auth');
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    if (!loading && requireAuth && !user) {
      setShowAuthModal(true);
    }
  }, [loading, requireAuth, user]);

  // Public pages render at once, so their text is in the server's HTML.
  if (loading && requireAuth) {
    return (
      <div className={styles.loadingContainer}>
        <div className={styles.loadingContent}>
          <div className={styles.loadingSpinner}></div>
          <span className={styles.loadingText}>{t('checkingAuth')}</span>
        </div>
      </div>
    );
  }

  if (requireAuth && !user) {
    if (fallback) {
      return <>{fallback}</>;
    }

    return (
      <div className={styles.authRequiredContainer}>
        <div className={styles.authRequiredContent}>
          <div className={styles.authRequiredMessage}>
            <h2 className={styles.authRequiredTitle}>{t('authRequired')}</h2>
            <p className={styles.authRequiredDescription}>
              {t('authRequiredDescription')}
            </p>
          </div>
          <div className={styles.authButtonContainer}>
            <button
              onClick={() => setShowAuthModal(true)}
              className={styles.authButton}
            >
              {t('login')}
            </button>
            <Link href="/" className={styles.backLink}>
              {t('backToTop')}
            </Link>
          </div>
          <AuthModal
            isOpen={showAuthModal}
            onClose={() => setShowAuthModal(false)}
            onSuccess={() => setShowAuthModal(false)}
          />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}