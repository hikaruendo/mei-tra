import type { PropsWithChildren } from 'react';

import { AuthProvider } from '@/context/AuthContext';
import { BgmProvider } from '@/context/BgmContext';
import { ButtonSoundProvider } from '@/context/ButtonSoundContext';
import { GameProvider } from '@/context/GameContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { SocialProvider } from '@/context/SocialContext';

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <AuthProvider>
      <GameProvider>
        <SocialProvider>
          <NotificationProvider>
            <BgmProvider>
              <ButtonSoundProvider>{children}</ButtonSoundProvider>
            </BgmProvider>
          </NotificationProvider>
        </SocialProvider>
      </GameProvider>
    </AuthProvider>
  );
}
