import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as Speech from 'expo-speech';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useArriveAtStop, useEndTrip } from '../api/use-active-trip';
import { useCurrentJob } from '../api/use-jobs';
import { useNearbyHazards } from '../api/use-hazards';
import { useNearbySafeParkingSpots } from '../api/use-parking';
import { ACTION_COLOURS, ActionCard } from '../components/ui/action-card';
import { ButtonColumns, ROUND_BUTTON } from '../components/ui/button-columns';
import { useLandscape } from '../hooks/use-landscape';
import { HazardDetailDrawer } from '../components/hazard-detail-drawer';
import { ParkingSpotDrawer } from '../components/parking-spot-drawer';
import { MarkPlaceSheet } from '../components/mark-place-sheet';
import { ReportCameraSheet } from '../components/report-camera-sheet';
import { isCameraType, withoutCameras } from '../lib/camera-report';
import { PlaceSheet } from '../components/place-sheet';
import { SosButton } from '../components/sos-button';
import { WeatherButton } from '../components/weather-button';
import { useMyPlaces } from '../api/use-places';
import type { SavedPlaceDto } from '@wagonwise/contracts/places';
import { thinPoints } from '../lib/thin-points';
import { OpenSettingsButton } from '../components/open-settings-button';
import { HoursSharingChip } from '../components/hours-sharing-chip';
import { NoSignalChip } from '../components/no-signal-chip';
import { PositionSharingChip } from '../components/position-sharing-chip';
import { isSharingPosition } from '../lib/job-position-reporting';
import { TurnBanner } from '../components/turn-banner';
import { RouteMap, type RouteMapHandle } from '../components/route-map';
import { RoundButton } from '../components/ui/round-button';
import { useHazardVoiceWarnings } from '../hooks/use-hazard-voice-warnings';
import { useLiveLocation } from '../hooks/use-live-location';
import { useQuickVoiceReport } from '../hooks/use-quick-voice-report';
import { useReplanFromHere } from '../hooks/use-replan-from-here';
import { useCollapsingNotice } from '../hooks/use-collapsing-notice';
import { useHazardStillThere } from '../hooks/use-hazard-still-there';
import { useTurnAnnouncements } from '../hooks/use-turn-announcements';
import { useTurnGuidance } from '../hooks/use-turn-guidance';
import { useVoiceHazardReportFlow } from '../hooks/use-voice-hazard-report-flow';
import { breakNoticeKey, breakNoticeSpeech } from '../lib/break-notice';
import { savingText } from '../lib/faster-route';
import { MIC_OFF_MESSAGE } from '../lib/mic-off-message';
import { BreakCard } from '../components/break-card';
import { CollapsingNotice } from '../components/collapsing-notice';
import { FasterRouteCard } from '../components/faster-route-card';
import { useFasterRoute } from '../hooks/use-faster-route';
import { useTripTraffic } from '../hooks/use-trip-traffic';
import { cameraMarkers } from '../lib/camera-markers';
import { placeOnRoute, stillAhead } from '../lib/on-route';
import { congestionLines, sliceRoute } from '../lib/route-slice';
import { trafficExtraMinutes, trafficNote } from '../lib/trip-traffic';
import { useAutoStartHours } from '../hooks/use-auto-start-hours';
import { parkingOnly } from '../lib/parking-details';
import { HoursQuickBar } from '../components/hours-quick-bar';
import { parkingBeforeStop, planBreak } from '../lib/break-plan';
import { hoursStatus } from '../lib/driver-hours';
import { currentActivity } from '../lib/shift-log';
import { useShiftStore } from '../state/shift-store';
import { computeEta } from '../lib/eta';
import { arrivalStep, navigationTarget } from '../lib/job-navigation';
import { jobsErrorMessage, routingErrorMessage } from '../lib/error-messages';
import { formatTime } from '../lib/format-date';
import { formatMeasurement, HAZARD_TYPE_LABELS } from '../lib/hazard-labels';
import { hazardsToggleLabel } from '../lib/hazards-on-route-summary';
import {
  activeKind as activeQuickReportKind,
  isBusy as isQuickReportBusy,
  isListening as isQuickReportListening,
  outcomeMessage as quickReportOutcome,
  type QuickReportKind,
  type QuickVoiceReportState,
} from '../lib/quick-voice-report-reducer';
import { decodePolyline6 } from '../lib/polyline';
import { routeProgress } from '../lib/route-progress';
import { speedLimitHere } from '../lib/speed-limit';
import { useRouteSpeedLimits } from '../api/use-route-speed-limits';
import { SpeedLimitSignView } from '../components/speed-limit-sign';
import { GpsSpeedBox } from '../components/gps-speed-box';
import { gpsSpeedReading, speedUnitFor } from '../lib/gps-speed';
import { useGpsSpeedStore } from '../state/gps-speed-store';
import { useRouteCameras } from '../api/use-route-cameras';
import { CameraWarningCard } from '../components/camera-warning-card';
import { useCameraVoiceWarning } from '../hooks/use-camera-voice-warning';
import { useAutoClear } from '../hooks/use-auto-clear';
import { cameraOffsets, nextCameraAhead } from '../lib/camera-ahead';
import { useCurrentActiveTripStore } from '../state/current-active-trip-store';
import { useCurrentRoutePlanStore } from '../state/current-route-plan-store';
import { useStillThereStore } from '../state/still-there-store';
import { useMeasureUnitsStore } from '../state/measure-units-store';
import { formatRouteDistance } from '../lib/units';
import { trackFlow } from '../lib/flow-events';
import { useGuidanceStore } from '../state/guidance-store';
import { useReviewPromptStore } from '../state/review-prompt-store';
import { Icon, type IconName } from '../components/ui/icon';
import { useThemeColors, type ThemeColors } from '../theme/colors';
import { cardStyle, radius } from '../theme/tokens';

// Short, since four share one row over the map ("Report hazard" was cut to "Report …"); the same word as the home screen's card.
const VOICE_FLOW_LABEL: Record<string, string> = {
  idle: 'Hazard',
  'capturing-report': 'Listening…',
  'report-no-speech': 'Try again',
  parsing: 'Working…',
  'speaking-summary': 'Confirm…',
  'capturing-confirmation': 'Listening…',
  filing: 'Saving…',
  filed: 'Hazard',
  queued: 'Hazard',
  'draft-saved': 'Hazard',
  error: 'Try again',
};

const QUICK_REPORT_ICON: Record<QuickReportKind, IconName> = {
  traffic: 'alert',
  parking: 'parking',
};

const QUICK_REPORT_LABEL: Record<QuickReportKind, string> = {
  traffic: 'Traffic',
  parking: 'Parking',
};

/** The label for one quick-report button: its own name when idle (or while the other kind is
 *  running), progress text while its own report is in flight. */
function quickReportButtonLabel(kind: QuickReportKind, state: QuickVoiceReportState): string {
  if (activeQuickReportKind(state) !== kind) return QUICK_REPORT_LABEL[kind];
  switch (state.phase) {
    case 'asking-wait':
    case 'confirming':
      return 'Speaking…';
    case 'capturing-wait':
    case 'capturing-confirmation':
      return 'Listening…';
    case 'filing':
      return 'Sending…';
    default:
      return QUICK_REPORT_LABEL[kind];
  }
}

// A phase the driver can tap out of before it reaches its own natural end — every other phase
// either runs to completion on its own or is a resting state where tapping starts a fresh report.
const CANCELLABLE_PHASES = new Set(['capturing-report', 'capturing-confirmation']);

// "On your route" (design decision, 2026-09-24) — wider than a routing-avoidance check (30m,
// design doc §5), since this is just an on-map warning icon, not a decision to reroute around.
const ON_ROUTE_HAZARD_RADIUS_M = 750;
// Under the server's limit of 2000 corridor points per request.
const CORRIDOR_MAX_POINTS = 1500;
/** The route behind the driver stops being drawn in steps of this many metres. */
const DRAWN_LINE_STEP_M = 50;
/** ...and only while they are this close to the route. */
const DRAW_AHEAD_ONLY_WITHIN_M = 100;
// Parking a little further out than hazards: a layby just off the route is worth seeing.
const ON_ROUTE_PARKING_RADIUS_M = 1500;
/** Parking stays on the map until the lorry is this far past it. */
const PARKING_BEHIND_M = 500;
// A function of its own so the clock is read where it is used, not while the screen is drawn.
/** The hazards and cameras ahead are re-cut each time the lorry has moved this far, not every second. */
const AHEAD_STEP_M = 250;

/** How long the report buttons stay open on the map after a tap, when no voice report is running. */
const REPORT_OPEN_MS = 8_000;

/** How long a break or faster-route notice stays open before it shrinks to a small flag. */
const NOTICE_OPEN_MS = 12_000;

/** How long End trip stays armed after the first tap, waiting for the second. */
const END_TRIP_ARMED_MS = 5_000;

const clockNow = (): number => Date.now();

/**
 * The active-trip screen (design doc §8, M5.6): a map following the driver's live position, an
 * upcoming-hazards list, and a real "End trip" button. Reroute prompts arrive as M6.6's own
 * screen (`app/reroute/[id].tsx`), reached via notification, not from here. The mic button now
 * drives the full voice-report flow (M7.3): capture, parse, speak a confirmation back, listen for
 * yes/no, then file or save an unconfirmed draft — design doc §7 steps 1-4 end to end.
 */
export default function ActiveTripScreen() {
  // For as long as this screen is mounted, i.e. for the life of the trip — a driver glancing at
  // the map every few minutes shouldn't have to unlock their phone each time (field feedback,
  // 2026-09-26). Released automatically on unmount (ending the trip, or navigating away).
  useKeepAwake();

  const router = useRouter();
  const trip = useCurrentActiveTripStore((s) => s.trip);
  const clearTrip = useCurrentActiveTripStore((s) => s.clear);
  // The driver's choice for the driving-hours clock when a route starts (start it, ask, or leave it to the buttons).
  useAutoStartHours(trip?.id);
  const plan = useCurrentRoutePlanStore((s) => s.plan);
  const clearPlan = useCurrentRoutePlanStore((s) => s.clear);
  const location = useLiveLocation({ fast: true });
  const endTrip = useEndTrip();
  // A company job being driven (the "Start" on the job screen): the arrival is confirmed from here,
  // so a driver never has to leave the navigation to tell dispatch they have got there.
  const job = useCurrentJob();
  const advanceJob = useArriveAtStop();
  const arrival = job.data ? arrivalStep(job.data) : undefined;
  const voiceFlow = useVoiceHazardReportFlow(location.point);
  const quickReport = useQuickVoiceReport(location.point);

  // decodePolyline6 is a pure function of plan.geometry — no need to redo it on every
  // unrelated re-render (e.g. a location update).
  const routeLine = useMemo(() => (plan ? decodePolyline6(plan.geometry) : undefined), [plan]);
  // The route as the corridor for "what is near it" requests, thinned to fit: the server takes at most
  // 2000 points and a route across Britain has tens of thousands, which would have failed outright.
  const corridor = useMemo(
    () => thinPoints(routeLine?.map(([lon, lat]) => ({ lat, lon })) ?? [], CORRIDOR_MAX_POINTS),
    [routeLine],
  );
  const nearbyHazards = useNearbyHazards(corridor, ON_ROUTE_HAZARD_RADIUS_M);
  // Safe parking along the route, so a spot marked while driving is on the map where it was marked.
  // Thinned: the request takes at most 2000 points and a long route has more.
  const nearbyParking = useNearbySafeParkingSpots(corridor, ON_ROUTE_PARKING_RADIUS_M);
  // Where along the route each spot is, worked out once; the map then draws only the ones still ahead (see `mapParking`).
  const parkingAlongRoute = useMemo(
    () =>
      (nearbyParking.data ?? []).map((s) => ({
        item: { id: s.id, location: s.location, kind: s.kind },
        offsetM: routeLine ? routeProgress(routeLine, s.location).traveledMetres : 0,
      })),
    [nearbyParking.data, routeLine],
  );
  // Whether the map is following the driver. When they move it away, a Recenter button appears; it is
  // gone again as soon as the map is following. (The map's own small button sat under the turn card.)
  const mapRef = useRef<RouteMapHandle>(null);
  const [following, setFollowing] = useState(true);
  // The list of hazards on the route is folded away once a trip is under way, so the panel is little more than End trip and
  // the map keeps the screen. One tap on the hazards button opens it.
  const [hazardsOpen, setHazardsOpen] = useState(false);
  // The turn card is one, two or three lines, so the cards under it start a fixed gap below its measured height.
  const [turnBannerHeight, setTurnBannerHeight] = useState(80);
  const myPlaces = useMyPlaces();
  const mapPlaces = useMemo(
    () => myPlaces.places.map((p) => ({ id: p.id, category: p.category, location: p.location })),
    [myPlaces.places],
  );
  const [selectedPlace, setSelectedPlace] = useState<SavedPlaceDto | undefined>(undefined);
  const [markingPlace, setMarkingPlace] = useState(false);
  const [reportingCamera, setReportingCamera] = useState(false);
  // The report buttons (traffic, hazard, parking, camera) fold into one round button so the map keeps the room: they open for a
  // few seconds, and stay while a voice report is running.
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTaps, setReportTaps] = useState(0);
  // End trip takes two taps: it is a wide button at the bottom edge of a phone in a cradle, and one stray touch used to end the
  // trip and clear the route. The first tap arms it for a few seconds; nothing here needs typing or a small target.
  const [endArmed, setEndArmed] = useState(false);
  useAutoClear(endArmed, END_TRIP_ARMED_MS, () => setEndArmed(false));
  const [selectedParkingId, setSelectedParkingId] = useState<string | undefined>(undefined);
  const selectedParking = nearbyParking.data?.find((s) => s.id === selectedParkingId);
  const nearbyHazardsData = nearbyHazards.data;
  // A stable array: a new one every render (once a second, with the position) made every hazard
  // marker update on the map each time.
  const [selectedHazardId, setSelectedHazardId] = useState<string | undefined>(undefined);
  const insets = useSafeAreaInsets();
  const distanceUnit = useMeasureUnitsStore((s) => s.distance);
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A phone in a cradle on its side is wide and short: the end-trip panel moves from under the map to a column beside it, and the
  // round buttons make two columns under the turn card's height, so the map keeps its room.
  const landscape = useLandscape();
  const [mapAreaHeight, setMapAreaHeight] = useState(0);
  const [buttonsWidth, setButtonsWidth] = useState(ROUND_BUTTON);

  // `plan.hazardsOnRoute` is the authoritative "on this route" list (a real, ~30m-of-the-final-
  // route server query) but it's bare ids, nothing a driver can read. Cross-referencing against
  // `nearbyHazards`' fuller objects (already fetched for the map markers and the voice-warning
  // hook, a broader ~750m corridor check) gets a readable label without a second request — an id
  // that's since been dismissed/expired just doesn't render, which is correct for something no
  // longer actually there.
  const hazardsOnRoute = useMemo(() => {
    if (!plan || !nearbyHazardsData) return [];
    // Keyed by plain `string`, not the branded `HazardReportId` `hazard.id` actually is — the
    // ids traveling through `plan.hazardsOnRoute` are plain strings on the wire (`z.string()`,
    // not the branded schema), so the lookup below needs a plain-string key to match against.
    const byId = new Map<string, NonNullable<typeof nearbyHazardsData>[number]>(
      nearbyHazardsData.map((hazard) => [hazard.id, hazard]),
    );
    return plan.hazardsOnRoute
      .map((id) => byId.get(id))
      .filter((hazard): hazard is NonNullable<typeof hazard> => hazard !== undefined);
  }, [plan, nearbyHazardsData]);

  // The panel's list and count are hazards only: a camera is not one, and has its own warning and button.
  const listedHazards = useMemo(() => withoutCameras(hazardsOnRoute), [hazardsOnRoute]);

  // Live-updating ETA (part 2 of the planning-time one on route-overview.tsx): re-derived from
  // the driver's live position every time it updates (useLiveLocation, every ~3s/10m), by
  // snapping onto the route line and scaling the plan's total duration by how much of it is
  // left. No live position yet (denied/loading) falls back to the full planned duration from
  // now, rather than showing nothing.
  const progress = useMemo(
    () => (routeLine && location.point ? routeProgress(routeLine, location.point) : undefined),
    [routeLine, location.point],
  );
  const remainingDurationMin = plan ? plan.durationMin * (progress?.remainingFraction ?? 1) : 0;
  // The route's own time is the clear-road time. Live traffic and other drivers' reports on what is left are added to the
  // arrival time (asked of core every few minutes), and said on the card.
  const tripTraffic = useTripTraffic(trip?.id, location.point);
  const trafficMin = trafficExtraMinutes(tripTraffic);
  // Where traffic is held up ahead, drawn over the route in amber or red so it shows before the driver reaches it.
  const congestion = useMemo(
    () => congestionLines(routeLine, tripTraffic?.stretches ?? []),
    [routeLine, tripTraffic],
  );
  const eta = plan ? computeEta(new Date(), remainingDurationMin + trafficMin) : undefined;
  const remainingKm = progress ? progress.remainingMetres / 1000 : plan?.distanceKm;
  // The speed limit where the driver is, from the map data along the route. Nothing is shown where it is not known.
  const routeSpeedLimits = useRouteSpeedLimits(plan?.id);
  const speedSign = progress
    ? speedLimitHere(
        routeSpeedLimits.data?.zones,
        progress.traveledMetres,
        progress.totalMetres,
        progress.offRouteMetres,
      )
    : undefined;
  // The phone's GPS speed beside the sign, in the sign's unit, when the driver has not turned it off. Nothing while the phone has
  // no speed; shown even where the limit is not known.
  const gpsSpeedOn = useGpsSpeedStore((s) => s.enabled);
  const gpsSpeed = gpsSpeedOn
    ? gpsSpeedReading(location.speedMps, speedUnitFor(speedSign))
    : undefined;
  // Cameras on the route: worked out once per route, then the next one is picked from the driver's progress along it.
  const routeCameras = useRouteCameras(plan?.id);
  const cameraPositions = useMemo(
    () => (routeLine && routeCameras.data ? cameraOffsets(routeLine, routeCameras.data) : []),
    [routeLine, routeCameras.data],
  );
  // Hazards and cameras are drawn and spoken about only when they are on the route itself and still ahead. The query for
  // hazards near the route reaches 750 m either side, which in a town includes the next street over: not the driver's hazard.
  // Placed on the route once; the "ahead" cut is redone every 250 m, not every second, so the markers do not churn.
  const hazardsPlaced = useMemo(
    () =>
      routeLine && nearbyHazardsData
        ? placeOnRoute(routeLine, nearbyHazardsData, routeSpeedLimits.data)
        : [],
    [routeLine, nearbyHazardsData, routeSpeedLimits.data],
  );
  const aheadFromM = progress
    ? Math.floor(progress.traveledMetres / AHEAD_STEP_M) * AHEAD_STEP_M
    : 0;
  // The line drawn on the map is only the part still to drive: the road behind is not drawn over. Cut every 50 m, not every
  // second, and only while the driver is on the route (off it, the nearest point is not where they are).
  const drawnFromM =
    progress && progress.offRouteMetres <= DRAW_AHEAD_ONLY_WITHIN_M
      ? Math.floor(progress.traveledMetres / DRAWN_LINE_STEP_M) * DRAWN_LINE_STEP_M
      : 0;
  const totalM = progress?.totalMetres ?? 0;
  const drawnLine = useMemo(
    () =>
      routeLine && drawnFromM > 0 && totalM > 0
        ? sliceRoute(routeLine, drawnFromM / totalM, 1)
        : routeLine,
    [routeLine, drawnFromM, totalM],
  );
  // Parking behind the lorry is no use to it: like hazards, only what is ahead is drawn (with a little behind, for a spot
  // just passed that the driver is turning back to).
  const mapParking = useMemo(
    () => stillAhead(parkingAlongRoute, aheadFromM, PARKING_BEHIND_M),
    [parkingAlongRoute, aheadFromM],
  );
  const hazardsAhead = useMemo(
    () => stillAhead(hazardsPlaced, aheadFromM),
    [hazardsPlaced, aheadFromM],
  );
  const mapHazards = useMemo(
    () =>
      hazardsAhead
        .filter((h) => !isCameraType(h.type))
        .map((h) => ({
          id: h.id,
          type: h.type,
          location: h.location,
          measurement: h.measurement,
        })),
    [hazardsAhead],
  );
  // Cameras on the map: the ones along the route from the map data and the ones drivers marked, in their own markers.
  const mapCameras = useMemo(
    () =>
      cameraMarkers(
        stillAhead(
          cameraPositions.map((c) => ({ item: c.camera, offsetM: c.offsetM })),
          aheadFromM,
        ),
        hazardsAhead,
      ),
    [cameraPositions, hazardsAhead, aheadFromM],
  );
  const cameraAhead = progress
    ? nextCameraAhead(cameraPositions, progress.traveledMetres, progress.offRouteMetres)
    : undefined;

  // Break planning: only for a driver who is using the driving-hours clock (a shift is on). When the route runs past the
  // time they have, say when a break is needed, offer parking before then, and put the break into the arrival time.
  const shiftLog = useShiftStore((s) => s.log);
  const shiftRules = useShiftStore((s) => s.rules);
  const shiftExtensions = useShiftStore((s) => s.extensionsLeft);
  const breakPlan = useMemo(() => {
    if (!plan || currentActivity(shiftLog) === undefined) return undefined;
    const at = clockNow();
    const status = hoursStatus(shiftLog, at, {
      rules: shiftRules,
      extensionsLeft: shiftExtensions,
    });
    return planBreak(status, shiftRules, remainingDurationMin, at);
  }, [plan, shiftLog, shiftRules, shiftExtensions, remainingDurationMin]);
  const breakParking = useMemo(
    () =>
      breakPlan && routeLine && location.point
        ? parkingBeforeStop(
            parkingOnly(nearbyParking.data ?? []),
            routeLine,
            location.point,
            breakPlan,
            remainingDurationMin,
          )
        : [],
    [breakPlan, routeLine, location.point, nearbyParking.data, remainingDurationMin],
  );

  const micBusy =
    voiceFlow.state.phase === 'parsing' ||
    voiceFlow.state.phase === 'speaking-summary' ||
    voiceFlow.state.phase === 'filing';
  const micActive = CANCELLABLE_PHASES.has(voiceFlow.state.phase);
  const quickBusy = isQuickReportBusy(quickReport.state);
  const quickListening = isQuickReportListening(quickReport.state);
  const quickInFlight = quickBusy || quickListening;
  // Muted while any voice report is listening or speaking — talking over that would be worse
  // than a missed warning.
  useHazardVoiceWarnings(
    routeLine,
    location.point,
    hazardsAhead,
    !micBusy && !micActive && !quickInFlight,
  );

  // Spoken turns and the turn card (P2-M10). Muted by the driver's toggle, and while a voice report
  // is listening or speaking, for the same reason as the hazard warnings above.
  const guidance = useTurnGuidance(routeLine, plan?.maneuvers, location.point);
  const belowTurn =
    insets.top + 8 + (guidance.next || guidance.offRoute ? turnBannerHeight + 8 : 0);
  const voiceMuted = useGuidanceStore((s) => s.muted);
  const setVoiceMuted = useGuidanceStore((s) => s.setMuted);
  const replan = useReplanFromHere();
  // A quicker route, offered (never forced) every few minutes while the app is in front.
  const fasterRoute = useFasterRoute(trip?.id, location.point, location.course);
  useTurnAnnouncements(guidance.utterance, !voiceMuted && !micBusy && !micActive && !quickInFlight);

  // The break and faster-route notices open in full with a buzz and a short spoken line, shrink to a small flag after a few
  // seconds, and can be opened again or dismissed. The line is not spoken over the mic, or when the driver has muted the voice.
  const canSpeak = !voiceMuted && !micBusy && !micActive && !quickInFlight;
  useCameraVoiceWarning(cameraAhead, canSpeak);
  const reportBusy = micBusy || micActive || quickBusy || quickListening;
  const reportShown = reportOpen || reportBusy;
  useAutoClear(
    reportOpen && !reportBusy,
    REPORT_OPEN_MS,
    () => setReportOpen(false),
    String(reportTaps),
  );
  // After passing a hazard they were warned about, a spoken "was it still there?" (3 a trip, 150 m past, off in More).
  const stillThereOn = useStillThereStore((s) => s.enabled);
  const stillThereHazards = useMemo(
    () => hazardsOnRoute.map((h) => ({ id: h.id, location: h.location, type: h.type })),
    [hazardsOnRoute],
  );
  const stillThere = useHazardStillThere(
    routeLine,
    location.point,
    stillThereHazards,
    stillThereOn && canSpeak,
  );
  const canSpeakRef = useRef(canSpeak);
  useEffect(() => {
    canSpeakRef.current = canSpeak;
  });
  const alertDriver = useCallback((line: string) => {
    Vibration.vibrate([0, 250, 120, 250]);
    if (line !== '' && canSpeakRef.current) Speech.speak(line, { language: 'en-GB' });
  }, []);
  const breakKey = breakPlan ? breakNoticeKey(breakPlan) : undefined;
  const breakNotice = useCollapsingNotice(breakKey, {
    autoCollapseMs: NOTICE_OPEN_MS,
    onAppear: () => breakPlan && alertDriver(breakNoticeSpeech(breakPlan)),
  });
  const fasterNotice = useCollapsingNotice(fasterRoute.offer?.key, {
    autoCollapseMs: NOTICE_OPEN_MS,
    onAppear: () => fasterRoute.offer && alertDriver(savingText(fasterRoute.offer.savingMinutes)),
  });

  const quickCard = (kind: QuickReportKind) => {
    const ownListening = quickListening && activeQuickReportKind(quickReport.state) === kind;
    const disabled =
      micBusy || micActive || quickBusy || stillThere.busy || (quickListening && !ownListening);
    return (
      <ActionCard
        key={kind}
        compact
        icon={QUICK_REPORT_ICON[kind]}
        iconColor={ACTION_COLOURS[kind]}
        label={quickReportButtonLabel(kind, quickReport.state)}
        active={ownListening}
        disabled={disabled}
        onPress={() => {
          setReportTaps((n) => n + 1);
          if (ownListening) quickReport.cancel();
          else quickReport.start(kind);
        }}
        testID={'quick-report-' + kind}
      />
    );
  };

  // Reachable with no current trip/plan only by navigating here directly, or after an app
  // relaunch mid-trip — the trip store is ephemeral (docs/progress.md, M5.6 deviations) and
  // doesn't survive one. Nothing to show, so send the driver back to plan a route rather than
  // rendering a blank screen.
  if (!trip || !plan) {
    return <Redirect href="/plan-route" />;
  }

  function handleArrived(): void {
    if (!job.data || !arrival || !trip || advanceJob.isPending || endTrip.isPending) return;
    // Arrived and the trip to this stop is over, together, and with no signal both are kept and sent later. The job screen has the next step.
    advanceJob.mutate(
      { jobId: job.data.id, status: arrival.to, tripId: trip.id },
      {
        onSuccess: () => {
          trackFlow('trip_ended', 'arrived_job');
          clearTrip();
          clearPlan();
          router.replace('/job');
        },
      },
    );
  }

  function handleEndTrip(): void {
    if (!trip || endTrip.isPending) return;
    if (!endArmed) {
      setEndArmed(true);
      return;
    }
    setEndArmed(false);
    endTrip.mutate(trip.id, {
      onSuccess: () => {
        trackFlow('trip_ended', 'end_button');
        clearTrip();
        clearPlan();
        router.replace('/home');
        // Back on the map with the trip done: the moment to ask for a rating, if it is time (lib/review-prompt.ts). After a job's
        // Arrived the driver goes on to proof of delivery, so it is not asked there.
        setTimeout(() => void useReviewPromptStore.getState().tripEnded(), 1500);
      },
    });
  }

  return (
    <View style={[styles.container, landscape && styles.containerLandscape]}>
      <View style={styles.mapArea} onLayout={(e) => setMapAreaHeight(e.nativeEvent.layout.height)}>
        <RouteMap
          ref={mapRef}
          onFollowingChange={setFollowing}
          hideRecenterButton
          origin={plan.origin}
          destination={plan.destination}
          routeLine={drawnLine}
          trafficLines={congestion}
          currentPosition={location.point}
          currentCourse={location.bearing}
          navigating
          hazards={mapHazards}
          cameras={mapCameras}
          onCameraPress={setSelectedHazardId}
          parkingSpots={mapParking}
          onParkingSpotPress={setSelectedParkingId}
          places={mapPlaces}
          onPlacePress={(id) => setSelectedPlace(myPlaces.places.find((p) => p.id === id))}
          onHazardPress={setSelectedHazardId}
        />

        <View
          style={[
            styles.turnBanner,
            { top: insets.top + 8 },
            landscape && { right: buttonsWidth + 28 },
          ]}
          pointerEvents="box-none"
          onLayout={(event) => setTurnBannerHeight(event.nativeEvent.layout.height)}
        >
          <TurnBanner
            next={guidance.next}
            offRoute={guidance.offRoute}
            muted={voiceMuted}
            replanning={replan.isPending}
            replanFailed={replan.isError}
            onToggleMute={() => void setVoiceMuted(!voiceMuted)}
            onReplan={() => {
              if (location.point)
                replan.mutate({ here: location.point, headingDeg: location.course });
            }}
          />
        </View>

        {/* Always there, on the map and not behind a menu: mark the spot you are on (a farm gate, a yard
            entrance). Recenter joins it below once the map has been moved away. */}
        <ButtonColumns
          buttons={[
            <WeatherButton key="weather" point={location.point} />,
            <RoundButton
              key="report"
              icon="message-alert-outline"
              label={
                reportShown
                  ? 'Hide the report buttons'
                  : 'Report traffic, a hazard, parking or a camera'
              }
              active={reportShown}
              onPress={() => {
                setReportOpen(!reportShown);
                setReportTaps((n) => n + 1);
              }}
              testID="report-menu-button"
            />,
            <RoundButton
              key="mark"
              icon="map-marker-plus-outline"
              label="Mark a place here"
              onPress={() => setMarkingPlace(true)}
              testID="mark-place-button"
            />,
            <SosButton key="sos" point={location.point} />,
            ...(following
              ? []
              : [
                  <RoundButton
                    key="recenter"
                    icon="crosshairs-gps"
                    label="Centre the map on me"
                    onPress={() => mapRef.current?.recenter()}
                    testID="recenter-button"
                  />,
                ]),
          ]}
          // On its side the buttons start level with the turn card, in as many columns as the height needs, and the cards
          // beside them stop short of them.
          availableHeight={
            landscape && mapAreaHeight > 0 ? mapAreaHeight - insets.top - 20 : undefined
          }
          style={{ top: landscape ? insets.top + 8 : belowTurn }}
          onWidth={setButtonsWidth}
        />

        {eta && (
          <View style={[styles.etaCard, { top: belowTurn }]} testID="active-trip-eta">
            <Icon name="clock-outline" size={22} color={colors.accent} />
            <View>
              <Text style={styles.etaTime}>
                ETA{' '}
                {formatTime(
                  breakPlan?.kind === 'break' && breakPlan.arrivalMs !== null
                    ? new Date(breakPlan.arrivalMs)
                    : eta,
                )}
                {breakPlan?.kind === 'break' ? ' with break' : ''}
              </Text>
              <Text style={styles.etaDistance}>
                {remainingKm === undefined ? '' : formatRouteDistance(remainingKm, distanceUnit)}{' '}
                left
                {trafficNote(trafficMin) === undefined ? '' : ` · ${trafficNote(trafficMin)}`}
              </Text>
            </View>
          </View>
        )}

        {(breakPlan || fasterRoute.offer) && (
          <View
            style={[
              styles.topStack,
              { top: belowTurn + 72 },
              landscape && { right: buttonsWidth + 28 },
            ]}
            pointerEvents="box-none"
          >
            {breakPlan && (
              <CollapsingNotice
                mode={breakNotice.mode}
                onExpand={breakNotice.expand}
                onDismiss={breakNotice.dismiss}
                flagIcon="coffee-outline"
                flagLabel="Break needed"
                flagColor={breakPlan.kind === 'limit' ? colors.danger : colors.warning}
                testID="break-notice"
              >
                <BreakCard
                  plan={breakPlan}
                  parking={breakParking}
                  onPickParking={(spot) => setSelectedParkingId(spot.id)}
                  style={styles.noticeCard}
                />
              </CollapsingNotice>
            )}
            {fasterRoute.offer && (
              <CollapsingNotice
                mode={fasterNotice.mode}
                onExpand={fasterNotice.expand}
                onDismiss={() => {
                  fasterNotice.dismiss();
                  fasterRoute.keep();
                }}
                flagIcon="directions-fork"
                flagLabel="Faster route"
                flagColor={colors.accentGreen}
                testID="faster-notice"
              >
                <FasterRouteCard
                  offer={fasterRoute.offer}
                  switching={fasterRoute.switching}
                  failed={fasterRoute.switchFailed}
                  onSwitch={fasterRoute.switchNow}
                  onKeep={fasterRoute.keep}
                  style={styles.noticeCard}
                />
              </CollapsingNotice>
            )}
          </View>
        )}

        <ReportCameraSheet visible={reportingCamera} onClose={() => setReportingCamera(false)} />
        <MarkPlaceSheet
          visible={markingPlace}
          onClose={() => setMarkingPlace(false)}
          stopName={job.data ? navigationTarget(job.data)?.stop.name : undefined}
          companyId={myPlaces.markingCompanyId}
        />

        <PlaceSheet
          place={selectedPlace}
          onClose={() => setSelectedPlace(undefined)}
          shareCompanyId={myPlaces.markingCompanyId}
        />

        <ParkingSpotDrawer spot={selectedParking} onClose={() => setSelectedParkingId(undefined)} />

        <HazardDetailDrawer
          hazardId={selectedHazardId}
          onClose={() => setSelectedHazardId(undefined)}
        />

        {/* Semi-visible overlay, not a solid full-width bar (design decision, 2026-09-24) — the
            mic is available throughout a trip, but shouldn't compete with the map for attention
            until a driver actually wants it. */}
        <View
          style={[styles.micOverlay, landscape && { right: buttonsWidth + 28 }]}
          pointerEvents="box-none"
        >
          {/* The speed limit and the next camera sit in this stack, above the clock, so the clock opening or growing pushes them up
              instead of covering them. */}
          {(speedSign || cameraAhead || gpsSpeed) && (
            <View style={styles.bottomLeft} pointerEvents="none">
              {cameraAhead && <CameraWarningCard ahead={cameraAhead} />}
              {(speedSign || gpsSpeed) && (
                <View style={styles.speedRow}>
                  {speedSign && <SpeedLimitSignView sign={speedSign} />}
                  {gpsSpeed && <GpsSpeedBox reading={gpsSpeed} />}
                </View>
              )}
            </View>
          )}
          {/* The driving-hours clock, one tap from the map: what they are doing, the time left, and four big buttons to change it. */}
          <HoursQuickBar />
          {voiceFlow.state.phase === 'speaking-summary' && (
            <Text style={styles.overlayFootnote} testID="voice-report-summary">
              “{voiceFlow.state.summary}”
            </Text>
          )}
          {voiceFlow.state.phase === 'filed' && (
            <Text style={styles.overlayFootnote} testID="voice-report-status">
              Saved.
            </Text>
          )}
          {voiceFlow.state.phase === 'queued' && (
            <Text style={styles.overlayFootnote} testID="voice-report-status">
              Saved. This will be sent automatically once you’re back online.
            </Text>
          )}
          {voiceFlow.state.phase === 'draft-saved' && (
            <Text style={styles.overlayFootnote} testID="voice-report-status">
              Not filed. Saved as a draft to review when you’re parked.
            </Text>
          )}
          {voiceFlow.state.phase === 'error' && (
            <Text style={styles.overlayFootnote}>{voiceFlow.state.message}</Text>
          )}
          {(voiceFlow.state.phase === 'error' && voiceFlow.state.message === MIC_OFF_MESSAGE) ||
          (quickReport.state.phase === 'error' && quickReport.state.message === MIC_OFF_MESSAGE) ? (
            <OpenSettingsButton />
          ) : null}
          {quickReport.state.phase === 'confirming' && (
            <Text style={styles.overlayFootnote} testID="quick-report-prompt">
              “{quickReport.state.prompt}”
            </Text>
          )}
          {quickReportOutcome(quickReport.state) !== undefined && (
            <Text style={styles.overlayFootnote} testID="quick-report-status">
              {quickReportOutcome(quickReport.state)}
            </Text>
          )}
          {quickReport.canUndoParking && (
            <TouchableOpacity
              style={styles.undoButton}
              onPress={quickReport.undoParking}
              accessibilityRole="button"
              testID="undo-parking-button"
            >
              <Text style={styles.undoButtonText}>Undo</Text>
            </TouchableOpacity>
          )}

          {/* Traffic, hazard and parking: the same cards as the home screen, a size smaller so
              they cover less of the map. One tap each, then entirely by voice (AGENTS.md: nothing
              on this screen needs typing or small taps while moving). Only one voice report runs at
              a time; a card being listened to turns red and cancels on a second tap. */}
          {reportShown && (
            <View style={styles.quickReportRow}>
              {quickCard('traffic')}
              <ActionCard
                compact
                icon="microphone"
                iconColor={ACTION_COLOURS.hazard}
                label={VOICE_FLOW_LABEL[voiceFlow.state.phase]}
                active={micActive}
                disabled={micBusy || quickInFlight}
                onPress={() => {
                  setReportTaps((n) => n + 1);
                  if (micActive) voiceFlow.reset();
                  else voiceFlow.start();
                }}
                testID="voice-report-button"
              />
              {quickCard('parking')}
              <ActionCard
                compact
                icon="camera-plus-outline"
                iconColor={ACTION_COLOURS.camera}
                label="Camera"
                disabled={reportBusy}
                onPress={() => {
                  setReportOpen(false);
                  setReportingCamera(true);
                }}
                testID="report-camera-button"
              />
            </View>
          )}
        </View>
      </View>

      <PanelFrame
        landscape={landscape}
        styles={styles}
        insets={insets}
        footer={
          <View style={styles.bottomRow}>
            <TouchableOpacity
              style={styles.hazardsToggle}
              onPress={() => setHazardsOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel={hazardsToggleLabel(listedHazards.length, hazardsOpen)}
              testID="hazards-toggle-button"
            >
              <Icon
                name="alert-outline"
                size={24}
                color={listedHazards.length > 0 ? colors.warning : colors.textDim}
              />
              <Text style={styles.hazardsToggleCount}>{listedHazards.length}</Text>
              <Icon
                name={hazardsOpen ? 'chevron-down' : 'chevron-up'}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.endButton,
                endArmed && styles.endButtonArmed,
                endTrip.isPending && styles.buttonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel={endArmed ? 'Tap again to end the trip' : 'End trip'}
              disabled={endTrip.isPending}
              onPress={handleEndTrip}
              testID="end-trip-button"
            >
              {endTrip.isPending ? (
                <ActivityIndicator color={colors.danger} />
              ) : (
                <Text style={[styles.endButtonText, endArmed && styles.endButtonTextArmed]}>
                  {endArmed ? 'Tap again to end' : 'End trip'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        }
      >
        <NoSignalChip />
        {job.data && isSharingPosition(job.data.status, true) && <PositionSharingChip />}
        <HoursSharingChip />

        {location.status === 'denied' && (
          <>
            <Text style={styles.hint}>
              Location access is off, so the map won’t follow you. Road signs and your own judgement
              still apply.
            </Text>
            <OpenSettingsButton />
          </>
        )}

        {hazardsOpen && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Hazards on this route</Text>
            {listedHazards.length === 0 ? (
              <Text style={styles.sectionEmpty}>None reported.</Text>
            ) : (
              listedHazards.map((hazard) => (
                <TouchableOpacity
                  key={hazard.id}
                  onPress={() => setSelectedHazardId(hazard.id)}
                  testID={`hazard-list-item-${hazard.id}`}
                >
                  <View style={styles.hazardRow}>
                    <Icon name="alert-outline" size={22} color={colors.warning} />
                    <Text style={styles.sectionItem}>
                      {HAZARD_TYPE_LABELS[hazard.type]}
                      {hazard.measurement ? ` · ${formatMeasurement(hazard.measurement)}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {job.data && arrival && (
          <View style={styles.jobBar} testID="trip-job-bar">
            <Text style={styles.jobBarText}>Job {job.data.reference}</Text>
            {advanceJob.isError && (
              <Text style={styles.error}>{jobsErrorMessage(advanceJob.error)}</Text>
            )}
            <TouchableOpacity
              style={[
                styles.button,
                (advanceJob.isPending || endTrip.isPending) && styles.buttonDisabled,
              ]}
              disabled={advanceJob.isPending || endTrip.isPending}
              onPress={handleArrived}
              testID="trip-arrived-button"
            >
              {advanceJob.isPending ? (
                <ActivityIndicator color={colors.textOnAccent} />
              ) : (
                <Text style={styles.buttonText}>{arrival.label}</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {endTrip.isError && <Text style={styles.error}>{routingErrorMessage(endTrip.error)}</Text>}
      </PanelFrame>
    </View>
  );
}

/**
 * The panel under the map: chips, the hazards list, the job's Arrived button and, last, hazards count and End trip. On a phone on
 * its side it is a column beside the map instead, with everything above `footer` scrolling and the footer (End trip) pinned to the
 * bottom, so the one button a driver must always be able to reach never scrolls away.
 */
function PanelFrame({
  landscape,
  styles,
  insets,
  footer,
  children,
}: {
  readonly landscape: boolean;
  readonly styles: ReturnType<typeof createStyles>;
  readonly insets: { readonly top: number; readonly bottom: number };
  readonly footer: ReactNode;
  readonly children: ReactNode;
}) {
  const bottom = Math.max(insets.bottom, 12) + 4;
  if (!landscape) {
    return (
      <View style={[styles.panel, { paddingBottom: bottom }]}>
        {children}
        {footer}
      </View>
    );
  }
  return (
    <View
      style={[
        styles.panel,
        styles.panelLandscape,
        { paddingTop: insets.top + 8, paddingBottom: bottom },
      ]}
    >
      <ScrollView
        style={styles.panelScroll}
        contentContainerStyle={styles.panelScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    containerLandscape: { flexDirection: 'row' },
    // A column beside the map: rounded on the side that meets it, running the full height.
    panelLandscape: {
      width: 280,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: 0,
      borderBottomLeftRadius: radius.sheet,
      paddingTop: 16,
    },
    panelScroll: { flexShrink: 1, flexGrow: 0 },
    panelScrollContent: { gap: 12, paddingBottom: 12 },
    mapArea: {
      flex: 1,
      position: 'relative',
    },
    micOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 24,
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
    },
    // The mic overlay floats on top of the map itself, not the themed chrome around it — kept as
    // fixed dark/translucent values in both themes so it stays legible against the map's own
    // (unthemed) imagery rather than washing out against a light background.
    overlayFootnote: {
      fontSize: 16,
      color: '#E5E7EB',
      textAlign: 'center',
      backgroundColor: 'rgba(11, 18, 32, 0.85)',
      borderRadius: 12,
      padding: 10,
    },
    // Big enough to hit while driving: it is only there for a few seconds after marking parking.
    undoButton: {
      minHeight: 48,
      paddingHorizontal: 28,
      borderRadius: 16,
      backgroundColor: colors.accent,
      justifyContent: 'center',
      alignItems: 'center',
    },
    undoButtonText: { fontSize: 18, fontWeight: '700', color: colors.textOnAccent },
    panel: {
      ...cardStyle(colors),
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingHorizontal: 16,
      paddingTop: 16,
      gap: 12,
    },
    turnBanner: { position: 'absolute', left: 16, right: 16 },
    bottomLeft: { alignSelf: 'flex-start', gap: 12, alignItems: 'flex-start' },
    speedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    etaCard: {
      ...cardStyle(colors),
      position: 'absolute',
      left: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 6,
      paddingHorizontal: 12,
    },
    topStack: { position: 'absolute', left: 16, right: 80, gap: 8 },
    // Room on the right of a notice for its dismiss button.
    noticeCard: { paddingRight: 44 },
    etaTime: { fontSize: 18, fontWeight: '800', color: colors.text },
    etaDistance: { fontSize: 16, color: colors.textMuted },
    // Tall enough to hit from the driver's seat: the row was only as high as its icon.
    hazardRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
    hint: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center',
    },
    section: {
      gap: 4,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textMuted,
      textTransform: 'uppercase',
    },
    sectionEmpty: {
      fontSize: 16,
      color: colors.textSecondary,
    },
    sectionItem: {
      fontSize: 16,
      color: colors.textSecondary,
    },
    quickReportRow: {
      flexDirection: 'row',
      gap: 8,
      alignSelf: 'stretch',
    },
    jobBar: {
      gap: 8,
    },
    jobBarText: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    button: {
      minHeight: 52,
      backgroundColor: colors.accent,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
    },
    bottomRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
    hazardsToggle: {
      minHeight: 52,
      minWidth: 96,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 12,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    hazardsToggleCount: { fontSize: 18, fontWeight: '800', color: colors.text },
    endButton: {
      flex: 1,
      minHeight: 52,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: colors.danger,
      justifyContent: 'center',
      alignItems: 'center',
    },
    endButtonText: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.danger,
    },
    endButtonArmed: { backgroundColor: colors.danger },
    // The screen's own background colour, not white: the dark theme's red is a soft one and white on it was hard to read.
    endButtonTextArmed: { color: colors.background },
    buttonDisabled: {
      opacity: 0.5,
    },
    buttonText: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.textOnAccent,
    },
    error: {
      fontSize: 16,
      color: colors.danger,
      textAlign: 'center',
    },
  });
}
