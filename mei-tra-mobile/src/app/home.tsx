import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { CUSHION, TASSEL } from '@/components/menu/cushion-art';
import { Petals, ShojiGarden, useWind } from '@/components/menu/Garden';
import { MenuBar } from '@/components/menu/MenuBar';
import { MenuGate } from '@/components/menu/MenuGate';
import { PlayerPlate } from '@/components/menu/PlayerPlate';
import { StartChoice } from '@/components/menu/StartChoice';
import { ARROWS, StartTassel } from '@/components/menu/StartTassel';
import { GameLogNotice } from '@/components/settings/GameLogNotice';
import { BrandHeader } from '@/components/ui/BrandHeader';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Screen } from '@/components/ui/Screen';
import { useGame } from '@/context/GameContext';
import { useOpenActiveRoom } from '@/hooks/useOpenActiveRoom';
import { displayNameOf } from '@/lib/display-name';
import { useTheme } from '@/theme/themed';
import type { MobileAuthUser } from '@/types/auth';

/** Everything on the home except the hero and the notices, at the standard text size. */
const REST_HEIGHT = 168 + ARROWS;
/** The hero's height in widths of the cloth: the cushion, then the tassel on its corner. */
const HERO_RATIO = CUSHION.corner + TASSEL.below;
const DOORS_OPEN = 1100;
const DOORS_CLOSE = 700;

export default function HomeScreen() {
  return <MenuGate>{(user) => <Home user={user} />}</MenuGate>;
}

function Home({ user }: { user: MobileAuthUser }) {
  const router = useRouter();
  const { palette } = useTheme();
  const wind = useWind();
  const { connectionStatus, error, notice, recoveryNotice, refreshRooms, clearFeedback } = useGame();
  const activeRoomId = useOpenActiveRoom();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [pageHeight, setPageHeight] = useState(0);
  const [noticeHeight, setNoticeHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  // The cloth and the name plate share one width. The cushion gives way first, so the
  // plate clears the menu bar; its side tassels reach past the cloth and stay on screen.
  const room = (pageHeight || windowHeight - 180) - noticeHeight - REST_HEIGHT;
  const columnWidth = Math.max(212, Math.min(350, windowWidth * 0.84, room / HERO_RATIO));
  const picture = { width: columnWidth * CUSHION.width, height: columnWidth * CUSHION.height };
  // Only the tassel moves under a finger. The page scrolls when a small screen or large
  // text needs it; otherwise the whole cushion takes the pull too.
  const scrolls = contentHeight > pageHeight + 1;
  const reach = scrolls ? 0 : columnWidth * CUSHION.corner;
  const [choosing, setChoosing] = useState(false);
  // The home stays mounted under the room; an open choice would come back over it.
  if (choosing && activeRoomId) setChoosing(false);
  const doors = useRef(new Animated.Value(0)).current;
  // The choice stays until the doors have closed over it.
  const [choiceShown, setChoiceShown] = useState(false);
  const [opened, setOpened] = useState(false);
  // The petals only fly when the phone allows motion.
  const still = !wind;
  useEffect(() => {
    const sliding = Animated.timing(doors, {
      toValue: choosing ? 1 : 0,
      duration: still ? 0 : choosing ? DOORS_OPEN : DOORS_CLOSE,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    sliding.start(({ finished }) => {
      if (!finished) return;
      if (choosing) setOpened(true);
      else setChoiceShown(false);
    });
    return () => {
      sliding.stop();
      setOpened(false);
    };
  }, [choosing, doors, still]);
  const start = useCallback(() => {
    setChoiceShown(true);
    setChoosing(true);
  }, []);
  const close = useCallback(() => setChoosing(false), []);
  const open = (href: '/rooms' | '/tutorial') => {
    setChoosing(false);
    router.push(href);
  };

  return (
    <Screen backdrop={<><ShojiGarden open={doors} /><Petals wind={wind} /></>}>
      <Animated.View
        accessibilityElementsHidden={choosing}
        aria-hidden={choosing}
        importantForAccessibility={choosing ? 'no-hide-descendants' : 'auto'}
        style={[
          styles.page,
          {
            pointerEvents: choosing ? 'none' : 'auto',
            opacity: doors.interpolate({ inputRange: [0, 0.25, 1], outputRange: [1, 0, 0] }),
          },
        ]}
        testID="home-page"
      >
        <View style={styles.feedback}>
          <FeedbackBanner
            error={recoveryNotice ? null : error}
            notice={recoveryNotice ?? notice}
            onDismiss={clearFeedback}
          />
        </View>
        <ScrollView
          bounces={false}
          contentContainerStyle={styles.content}
          onContentSizeChange={(_width, height) => setContentHeight(height)}
          onLayout={({ nativeEvent }) => setPageHeight(nativeEvent.layout.height)}
          overScrollMode="never"
          scrollEnabled={scrolls}
          testID="home-scroll"
        >
          <View
            onLayout={({ nativeEvent }) => setNoticeHeight(nativeEvent.layout.height)}
            style={styles.notices}
          >
            {!activeRoomId && <GameLogNotice />}
            {connectionStatus !== 'connected' ? (
              <View style={{ borderRadius: 12, backgroundColor: palette.surface.felt }}>
                <ConnectionBanner onRetry={refreshRooms} status={connectionStatus} />
              </View>
            ) : null}
          </View>
          <View style={styles.hero}>
            <Image
              accessible={false}
              contentFit="fill"
              source={CUSHION.shadow}
              style={[styles.shadow, picture, { marginBottom: -picture.height }]}
            />
            <View
              style={[
                styles.cushion,
                picture,
                {
                  marginBottom: columnWidth * (CUSHION.corner - CUSHION.height),
                  // Centres the logo on the cloth; below the corner there is only shadow.
                  paddingBottom: columnWidth * (CUSHION.height - CUSHION.corner),
                },
              ]}
            >
              <Image
                accessible={false}
                contentFit="contain"
                source={CUSHION.image}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.logo}>
                <BrandHeader size="hero" />
              </View>
            </View>
            <View style={[styles.column, { width: columnWidth }]}>
              <StartTassel cloth={columnWidth} onStart={start} reach={reach} />
            </View>
          </View>
          <View style={[styles.column, { width: columnWidth }]}>
            <PlayerPlate name={displayNameOf(user)} uri={user.profile?.avatarUrl} />
          </View>
        </ScrollView>
        <Petals near wind={wind} />
        <MenuBar />
      </Animated.View>
      {choosing || choiceShown ? (
        <StartChoice
          active={choosing}
          doors={doors}
          opened={opened}
          onClose={close}
          onPlay={() => open('/rooms')}
          onTutorial={() => open('/tutorial')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  // No petal crosses a message.
  feedback: { zIndex: 1 },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 18,
    padding: 16,
  },
  notices: { gap: 18 },
  // The pulled tassel may hang in front of the name plate.
  hero: { zIndex: 1, flexGrow: 1, justifyContent: 'center' },
  shadow: { alignSelf: 'center' },
  // In front of the tassel, whose cord comes out from behind the cloth.
  cushion: {
    zIndex: 1,
    pointerEvents: 'none',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  column: { maxWidth: '100%', alignSelf: 'center' },
  logo: { width: '58%' },
});
