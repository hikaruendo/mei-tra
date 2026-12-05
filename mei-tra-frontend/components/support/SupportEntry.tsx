'use client';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { useSupportAccess } from '@/hooks/useSupportAccess';
export function SupportEntry() {
  const available = useSupportAccess();
  const t = useTranslations('support');
  return available ? <Link href="/support">{t('title')}</Link> : null;
}
