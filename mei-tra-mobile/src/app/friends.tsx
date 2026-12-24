import { useState } from 'react';

import { MenuGate } from '@/components/menu/MenuGate';
import { MenuScaffold } from '@/components/menu/MenuScaffold';
import { MenuTabs } from '@/components/menu/MenuTabs';
import { PlannedNotice } from '@/components/menu/PlannedNotice';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { t } from '@/i18n';
import { displayNameOf } from '@/lib/display-name';

export default function FriendsScreen() {
  const [tab, setTab] = useState<'friends' | 'blocked'>('friends');

  return (
    <MenuGate>
      {(user, goHome) => (
        <MenuScaffold
          header={
            <>
              <PlayerPlate name={displayNameOf(user)} uri={user.profile?.avatarUrl} />
              <MenuTabs
                onSelect={setTab}
                selected={tab}
                tabs={[
                  { value: 'friends', label: t('menu.friendsTab') },
                  { value: 'blocked', label: t('menu.blockedTab') },
                ]}
              />
            </>
          }
          onBack={goHome}
          title={t('menu.friends')}
        >
          <PlannedNotice>
            {t(tab === 'friends' ? 'menu.friendsPlanned' : 'menu.blockedPlanned')}
          </PlannedNotice>
        </MenuScaffold>
      )}
    </MenuGate>
  );
}
