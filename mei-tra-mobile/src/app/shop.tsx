import { MenuGate } from '@/components/menu/MenuGate';
import { MenuScaffold } from '@/components/menu/MenuScaffold';
import { PlannedNotice } from '@/components/menu/PlannedNotice';
import { t } from '@/i18n';

/** No price and no purchase button until in-app purchases exist. */
export default function ShopScreen() {
  return (
    <MenuGate>
      {(_user, goHome) => (
        <MenuScaffold onBack={goHome} title={t('menu.shop')}>
          <PlannedNotice>{t('menu.shopPlanned')}</PlannedNotice>
        </MenuScaffold>
      )}
    </MenuGate>
  );
}
