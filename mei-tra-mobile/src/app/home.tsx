import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { MenuBackdrop } from '@/components/menu/MenuBackdrop';
import { MenuBar } from '@/components/menu/MenuBar';
import { MenuGate } from '@/components/menu/MenuGate';
import { MenuSurfaceContext } from '@/components/menu/MenuSurfaceContext';
import { Crest } from '@/components/menu/Ornaments';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { StartSlider } from '@/components/menu/StartSlider';
import { GameLogNotice } from '@/components/settings/GameLogNotice';
import { SupportWidget } from '@/components/support/SupportWidget';
import { BrandHeader } from '@/components/ui/BrandHeader';
import { Button } from '@/components/ui/Button';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Screen } from '@/components/ui/Screen';
import { useGame } from '@/context/GameContext';
import { useOpenActiveRoom } from '@/hooks/useOpenActiveRoom';
import { t } from '@/i18n';
import { displayNameOf } from '@/lib/display-name';
import { palette } from '@/theme/palette';
import type { MobileAuthUser } from '@/types/auth';

export default function HomeScreen() {
  return <MenuGate>{(user) => <Home user={user} />}</MenuGate>;
}

function Home({ user }: { user: MobileAuthUser }) {
  const router = useRouter();
  const { connectionStatus, error, notice, recoveryNotice, refreshRooms, clearFeedback } = useGame();
  const activeRoomId = useOpenActiveRoom();
  const [supportOpen, setSupportOpen] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const start = useCallback(() => router.push('/rooms'), [router]);
  const name = displayNameOf(user);

  return (
    <Screen backdrop={<MenuBackdrop />}>
      <MenuSurfaceContext.Provider value={true}>
        <View
          accessibilityElementsHidden={supportOpen}
          aria-hidden={supportOpen}
          importantForAccessibility={supportOpen ? 'no-hide-descendants' : 'auto'}
          style={styles.page}
        >
          <FeedbackBanner
            error={recoveryNotice ? null : error}
            notice={recoveryNotice ?? notice}
            onDismiss={clearFeedback}
          />
          <ScrollView contentContainerStyle={styles.content}>
            {!activeRoomId && <GameLogNotice />}
            {connectionStatus !== 'connected' ? (
              <ConnectionBanner onRetry={refreshRooms} status={connectionStatus} />
            ) : null}
            <View style={styles.hero}>
              <View style={styles.crest}>
                <Crest />
                <BrandHeader size="hero" />
                <Crest flipped />
              </View>
              <StartSlider onStart={start} />
              <Button
                onPress={() => router.push('/tutorial')}
                testID="rooms-tutorial-link"
                variant="secondary"
              >
                {t('rooms.tutorialLink')}
              </Button>
            </View>
            <PlayerPlate
              name={name}
              note={t('rooms.greeting', { name })}
              uri={user.profile?.avatarUrl}
            />
          </ScrollView>
          <MenuBar onLayout={({ nativeEvent }) => setBarHeight(nativeEvent.layout.height)} />
        </View>
        {!activeRoomId && (
          <SupportWidget launcherStyle={{ bottom: barHeight + 10 }} onOpenChange={setSupportOpen} />
        )}
      </MenuSurfaceContext.Provider>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 18,
    padding: 16,
    // The support button floats here.
    paddingBottom: 76,
  },
  hero: { flexGrow: 1, justifyContent: 'center', gap: 24, paddingVertical: 12 },
  crest: {
    alignSelf: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    borderRadius: 12,
    backgroundColor: palette.menu.plate[1],
  },
});
