import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { OfflineManager } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { queryClient } from '../api/query-client';
import { useThemeColors } from '../theme/colors';
import { SignOutRedirect } from '../components/sign-out-redirect';
import { UpdateBanner } from '../components/update-banner';
import { useUpdateNoticeStore } from '../state/update-notice-store';
import { useHazardQueueFlush } from '../hooks/use-hazard-queue-flush';
import { useCheckQueueFlush } from '../hooks/use-check-queue-flush';
import { useProofOfDeliveryQueueFlush } from '../hooks/use-proof-of-delivery-queue-flush';
import { useSignatureQueueFlush } from '../hooks/use-signature-queue-flush';
import { useConnectionProbe } from '../hooks/use-connection-probe';
import { useTripOutboxFlush } from '../hooks/use-trip-outbox-flush';
import { useFlowEventsFlush } from '../hooks/use-flow-events-flush';
import { useFlowEventsStore } from '../state/flow-events-store';
import { useTripPersistence } from '../hooks/use-trip-persistence';
import { useVoiceList } from '../hooks/use-voice-list';
import { useOpportunisticRefresh } from '../hooks/use-opportunistic-refresh';
import { useRegisterPushToken } from '../hooks/use-register-push-token';
import { useShareHours } from '../hooks/use-share-hours';
import { useRerouteNotifications } from '../hooks/use-reroute-notifications';
import { useAuthStore } from '../state/auth-store';
import { useGuidanceStore } from '../state/guidance-store';
import { useFasterRouteStore } from '../state/faster-route-store';
import { useFuelChoiceStore } from '../state/fuel-choice-store';
import { useLengthUnitStore } from '../state/length-unit-store';
import { useLoadStore } from '../state/load-store';
import { useMeasureUnitsStore } from '../state/measure-units-store';
import { useGpsSpeedStore } from '../state/gps-speed-store';
import { useStillThereStore } from '../state/still-there-store';
import { useMapLayersStore } from '../state/map-layers-store';
import { useHoursStartStore } from '../state/hours-start-store';
import { useShiftStore } from '../state/shift-store';
import { useThemeStore } from '../state/theme-store';
import { useWalkthroughStore } from '../state/walkthrough-store';
import { useWhatsNewStore } from '../state/whats-new-store';
import { useUsualVehicleStore } from '../state/usual-vehicle-store';
import { useReviewPromptStore } from '../state/review-prompt-store';

/**
 * With the phone on its side, a camera cutout or the navigation bar can sit down the left or right edge. Every screen would have to
 * know that, so it is done once here: the app is padded in by those insets, and everything inside is told the sides have none
 * (top and bottom are left as they were, which is what the screens already use). Does nothing in portrait, where the sides are 0.
 */
function SideInsets({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const inner = useMemo(() => ({ ...insets, left: 0, right: 0 }), [insets]);
  return (
    <View
      style={{
        flex: 1,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        backgroundColor: colors.background,
      }}
    >
      <SafeAreaInsetsContext.Provider value={inner}>{children}</SafeAreaInsetsContext.Provider>
    </View>
  );
}

export default function RootLayout() {
  const mode = useThemeStore((s) => s.mode);
  const restoreAuth = useAuthStore((s) => s.restore);
  const restoreTheme = useThemeStore((s) => s.restore);
  const restoreGuidance = useGuidanceStore((s) => s.restore);
  const restoreShift = useShiftStore((s) => s.restore);
  const restoreHoursStart = useHoursStartStore((s) => s.restore);
  const restoreFasterRoute = useFasterRouteStore((s) => s.restore);
  const restoreFuelChoice = useFuelChoiceStore((s) => s.restore);
  const restoreLengthUnit = useLengthUnitStore((s) => s.restore);
  const restoreMeasureUnits = useMeasureUnitsStore((s) => s.restore);
  const restoreLoad = useLoadStore((s) => s.restore);
  const restoreStillThere = useStillThereStore((s) => s.restore);
  const restoreGpsSpeed = useGpsSpeedStore((s) => s.restore);
  const restoreMapLayers = useMapLayersStore((s) => s.restore);
  const restoreUpdateNotice = useUpdateNoticeStore((s) => s.restore);
  const restoreWalkthrough = useWalkthroughStore((s) => s.restore);
  const restoreWhatsNew = useWhatsNewStore((s) => s.restore);
  const restoreFlowEvents = useFlowEventsStore((s) => s.restore);
  const restoreUsualVehicle = useUsualVehicleStore((s) => s.restore);
  const restoreReviewPrompt = useReviewPromptStore((s) => s.restore);

  useEffect(() => {
    void restoreAuth();
    void restoreTheme();
    void restoreGuidance();
    void restoreShift();
    void restoreHoursStart();
    void restoreFasterRoute();
    void restoreFuelChoice();
    void restoreLengthUnit();
    void restoreMeasureUnits();
    void restoreLoad();
    void restoreStillThere();
    void restoreGpsSpeed();
    void restoreMapLayers();
    void restoreUpdateNotice();
    void restoreWalkthrough();
    void restoreWhatsNew();
    void restoreFlowEvents();
    void restoreUsualVehicle();
    void restoreReviewPrompt();
    // Keep more of the map on the phone, so places a driver has already seen draw straight away instead of waiting on the network
    // again. 250 MB is a few hundred miles of road map at the zoom levels used.
    OfflineManager.setMaximumAmbientCacheSize(250 * 1024 * 1024).catch(() => undefined);
  }, [
    restoreAuth,
    restoreTheme,
    restoreGuidance,
    restoreShift,
    restoreHoursStart,
    restoreFasterRoute,
    restoreFuelChoice,
    restoreLengthUnit,
    restoreMeasureUnits,
    restoreLoad,
    restoreStillThere,
    restoreGpsSpeed,
    restoreMapLayers,
    restoreUpdateNotice,
    restoreWalkthrough,
    restoreWhatsNew,
    restoreFlowEvents,
    restoreUsualVehicle,
    restoreReviewPrompt,
  ]);

  useVoiceList();
  useOpportunisticRefresh();
  useHazardQueueFlush();
  useProofOfDeliveryQueueFlush();
  useSignatureQueueFlush();
  useCheckQueueFlush();
  // The trip in progress is kept on the phone, and what the driver did with no signal (ending a trip, arriving) is sent when there is one.
  useTripPersistence();
  useTripOutboxFlush();
  useConnectionProbe();
  // Anonymous steps and choices, for judging screens (docs/flow-tracking-plan.md); off when the driver turns it off on More.
  useFlowEventsFlush();
  useShareHours();
  useRegisterPushToken();
  useRerouteNotifications();

  return (
    <QueryClientProvider client={queryClient}>
      {/* The driver's own choice (`state/theme-store.ts`), not the OS's `useColorScheme()` —
          a trucker's phone might already be locked to one OS-level mode for other reasons
          (docs/progress.md's field-testing backlog, 2026-09-25). */}
      <ThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>
        <SideInsets>
          <Stack screenOptions={{ headerShown: false }} />
          <SignOutRedirect />
          <UpdateBanner />
        </SideInsets>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
