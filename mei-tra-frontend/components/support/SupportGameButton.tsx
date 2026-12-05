'use client';
import { useTranslations } from 'next-intl';
import { useSupportAccess } from '@/hooks/useSupportAccess';
export function SupportGameButton({
  onOpen,
  className,
  wrapperClassName,
}: {
  onOpen: () => void;
  className?: string;
  wrapperClassName?: string;
}) {
  const available = useSupportAccess();
  const t = useTranslations('support');
  return available ? (
    <div className={wrapperClassName}>
      <button className={className} onClick={onOpen}>
        {t('title')}
      </button>
    </div>
  ) : null;
}
