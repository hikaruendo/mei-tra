import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { MenuBar } from '@/components/menu/MenuBar';
import { MenuGate } from '@/components/menu/MenuGate';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { StartChoice } from '@/components/menu/StartChoice';
import { StartSlider } from '@/components/menu/StartSlider';
import { GameLogNotice } from '@/components/settings/GameLogNotice';
import { SupportWidget } from '@/components/support/SupportWidget';
import { BrandHeader } from '@/components/ui/BrandHeader';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Screen } from '@/components/ui/Screen';
import { useGame } from '@/context/GameContext';
import { useOpenActiveRoom } from '@/hooks/useOpenActiveRoom';
import { displayNameOf } from '@/lib/display-name';
import type { MobileAuthUser } from '@/types/auth';

// The table's cushion without its middle button, which would touch the logo, and with
// a whole shadow: the table art is cropped through its own.
const CUSHION = require('../../assets/images/home-cushion.webp');
const CUSHION_RATIO = 960 / 868;
/** How much of the picture's width the cloth itself takes; the rest is tassels and shadow. */
const CLOTH_SHARE = 0.877;
/** Everything on the home except the cushion and the notices, at the standard text size. */
const REST_HEIGHT = 300;

export default function HomeScreen() {
  return <MenuGate>{(user) => <Home user={user} />}</MenuGate>;
}

function Home({ user }: { user: MobileAuthUser }) {
  const router = useRouter();
  const { connectionStatus, error, notice, recoveryNotice, refreshRooms, clearFeedback } = useGame();
  const activeRoomId = useOpenActiveRoom();
  const [supportOpen, setSupportOpen] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const [pageHeight, setPageHeight] = useState(0);
  const [noticeHeight, setNoticeHeight] = useState(0);
  // The cloth, the start track and the name plate share one width. The cushion gives way
  // first, so the plate clears the menu bar.
  const room = (pageHeight || windowHeight - 180) - noticeHeight - REST_HEIGHT;
  const columnWidth = Math.max(240, Math.min(350, room * CUSHION_RATIO * CLOTH_SHARE));
  const [choosing, setChoosing] = useState(false);
  // The home stays mounted under the room; an open choice would come back over it.
  if (choosing && activeRoomId) setChoosing(false);
  const start = useCallback(() => setChoosing(true), []);
  const open = (href: '/rooms' | '/tutorial') => {
    setChoosing(false);
    router.push(href);
  };

  return (
    <Screen>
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
        <ScrollView
          contentContainerStyle={styles.content}
          onLayout={({ nativeEvent }) => setPageHeight(nativeEvent.layout.height)}
        >
          <View
            onLayout={({ nativeEvent }) => setNoticeHeight(nativeEvent.layout.height)}
            style={styles.notices}
          >
            {!activeRoomId && <GameLogNotice />}
            {connectionStatus !== 'connected' ? (
              <ConnectionBanner onRetry={refreshRooms} status={connectionStatus} />
            ) : null}
          </View>
          <View style={styles.hero}>
            <View style={[styles.cushion, { width: columnWidth / CLOTH_SHARE }]}>
              <Image
                accessible={false}
                contentFit="contain"
                source={CUSHION}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.wordmark}>
                <BrandHeader size="hero" />
              </View>
            </View>
            <View style={[styles.column, { width: columnWidth }]}>
              <StartSlider onStart={start} />
            </View>
          </View>
          <View style={[styles.column, { width: columnWidth }]}>
            <PlayerPlate name={displayNameOf(user)} uri={user.profile?.avatarUrl} />
          </View>
        </ScrollView>
        <MenuBar onLayout={({ nativeEvent }) => setBarHeight(nativeEvent.layout.height)} />
      </View>
      <StartChoice
        onClose={() => setChoosing(false)}
        onPlay={() => open('/rooms')}
        onTutorial={() => open('/tutorial')}
        visible={choosing}
      />
      {!activeRoomId && (
        <SupportWidget launcherStyle={{ bottom: barHeight + 10 }} onOpenChange={setSupportOpen} />
      )}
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
  notices: { gap: 18 },
  hero: { flexGrow: 1, justifyContent: 'center', gap: 12 },
  cushion: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: CUSHION_RATIO,
  },
  column: { maxWidth: '100%', alignSelf: 'center' },
  wordmark: { width: '68%' },
});
