'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { useSupportAccess } from '@/hooks/useSupportAccess';

export function SupportAdminLink({
  className,
  onClick,
  role,
}: {
  className?: string;
  onClick?: () => void;
  role?: 'menuitem';
}) {
  const { operator } = useSupportAccess();
  const t = useTranslations('support');

  if (!operator) return null;

  return (
    <Link href="/support/admin" className={className} role={role} onClick={onClick}>
      {t('operator')}
    </Link>
  );
}
