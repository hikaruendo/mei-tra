import type { PropsWithChildren } from 'react';

import { AuthProvider } from '@/context/AuthContext';
import { BgmProvider } from '@/context/BgmContext';
import { GameProvider } from '@/context/GameContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { SocialProvider } from '@/context/SocialContext';

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <AuthProvider>
      <GameProvider>
        <SocialProvider>
          <NotificationProvider>
            <BgmProvider>{children}</BgmProvider>
          </NotificationProvider>
        </SocialProvider>
      </GameProvider>
    </AuthProvider>
  );
}
