import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNearbyCameras } from '../../api/use-cameras';
import { useNearbyCongestion } from '../../api/use-congestion';
import { useNearbyHazards } from '../../api/use-hazards';
import { useCurrentJob } from '../../api/use-jobs';
import { useNearbyClosures } from '../../api/use-closures';
import { useNearbyFuel } from '../../api/use-fuel';
import { useNearbySafeParkingSpots } from '../../api/use-parking';
import { HazardDetailDrawer } from '../../components/hazard-detail-drawer';
import { NoSignalChip } from '../../components/no-signal-chip';
import { OpenSettingsButton } from '../../components/open-settings-button';
import { WaitingForSignalNotice } from '../../components/waiting-for-signal-notice';
import { WhatsNewCard } from '../../components/whats-new-card';
import { useNavigateToPlace } from '../../hooks/use-navigate-to-spot';
import { useDrivingProfileId } from '../../hooks/use-parking-drive-times';
import { ClosureDrawer } from '../../components/closure-drawer';
import { FuelChoiceSwitch } from '../../components/fuel-choice-switch';
import { FuelStationDrawer } from '../../components/fuel-station-drawer';
import { ParkingSpotDrawer } from '../../components/parking-spot-drawer';
import { MarkPlaceSheet } from '../../components/mark-place-sheet';
import { ReportCameraSheet } from '../../components/report-camera-sheet';
import { cameraMarkers } from '../../lib/camera-markers';
import { isCameraType } from '../../lib/camera-report';
import { PlaceSheet } from '../../components/place-sheet';
import { SosButton } from '../../components/sos-button';
import { useMyPlaces, usePublicPlaces } from '../../api/use-places';
import type { SavedPlaceDto } from '@wagonwise/contracts/places';
import { JobCard } from '../../components/job-card';
import { RouteMap, type RouteMapHandle } from '../../components/route-map';
import { ACTION_COLOURS, ActionCard } from '../../components/ui/action-card';
import { ButtonColumns, ROUND_BUTTON } from '../../components/ui/button-columns';
import { Icon } from '../../components/ui/icon';
import { RoundButton } from '../../components/ui/round-button';
import { WeatherButton } from '../../components/weather-button';
import { SetUpLorryCard } from '../../components/setup/setup-steps';
import { useVehicleProfiles } from '../../api/use-vehicle-profiles';
import { needsSetup } from '../../lib/lorry-setup';
import { trackFlow } from '../../lib/flow-events';
import { useUsualVehicleStore } from '../../state/usual-vehicle-store';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { useLandscape } from '../../hooks/use-landscape';
import { useJobArrivalGeofence } from '../../hooks/use-job-arrival-geofence';
import { PositionSharingChip } from '../../components/position-sharing-chip';
import { isSharingPosition } from '../../lib/job-position-reporting';
import type { MapView } from '../../lib/map-view';
import { useCurrentActiveTripStore } from '../../state/current-active-trip-store';
import { useMapLayersStore } from '../../state/map-layers-store';
import { useJobPositionReporting } from '../../hooks/use-job-position-reporting';
import { useLiveLocation } from '../../hooks/use-live-location';
import { PausedCompanyNotice } from '../../components/paused-company-notice';
import { jobSubtitle, navigationTarget } from '../../lib/job-navigation';
import { useThemeColors, type ThemeColors } from '../../theme/colors';
import { cardStyle, radius } from '../../theme/tokens';

// "Within x amount of distance from you" (design decision, 2026-09-24) — a driver stood still or
// walking to the cab doesn't need a country-wide hazard feed, just what's actually around them.
const NEARBY_RADIUS_M = 5_000;
// Parking is looked for further out than hazards and traffic: a driver wants to see where the nearest
// safe place to stop is, and it is rarely within a few streets.
const NEARBY_PARKING_RADIUS_M = 20_000;

// Fuel is looked for as far out as parking, for the same reason, and the map shows the cheapest few within it.
const NEARBY_FUEL_RADIUS_M = 20_000;
const MAP_FUEL_LIMIT = 50;

// Closures on motorways and major A roads are looked for as far out as parking: a driver wants to see one before the junction before it.
const NEARBY_CLOSURES_RADIUS_M = 20_000;
const MAP_CLOSURES_LIMIT = 100;

// Space kept between the layers list and the report buttons below it.
const LAYERS_PANEL_GAP = 8;

// How long the map must stay still before the markers for that view are asked for.
const MAP_VIEW_SETTLE_MS = 500;

// Town-level, so a driver sees the streets and the next junction, not a street-by-street close-up.
const HOME_MAP_ZOOM = 14;

// Hazard, traffic and parking icons keep their own colour in both themes: they stand for what is
// on the map, so a driver learns one red-orange triangle, one orange cone, one blue P.

/**
 * The map is the app (design decision, 2026-09-24): a driver signs in and lands straight on a
 * full-screen map, the way a navigation app works. What floats over it follows the redesign mock
 * (2026-10-04): the current job as a card and a Menu shortcut along the top, round recentre and
 * layers buttons down the right, the three quick reports above a "Where to?" sheet. The tab bar
 * below holds everything else.
 */
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<RouteMapHandle>(null);
  // A continuous watch, not `useCurrentLocation`'s one-shot fix — this screen's dot is meant to
  // track where the driver actually is right now (design decision, "map is the app"), not a
  // snapshot cached from whenever this screen first happened to mount.
  const location = useLiveLocation();
  const [following, setFollowing] = useState(true);
  // What the map is showing once it has been moved away from the driver (settled for half a second, so panning does not ask the
  // server at every frame). While following, markers load around the driver as before; once panned or zoomed, around the screen.
  const [mapView, setMapView] = useState<MapView | undefined>(undefined);
  const settledView = useDebouncedValue(mapView, MAP_VIEW_SETTLE_MS);
  const elsewhere = following ? undefined : settledView;
  const viewTooWide = elsewhere?.tooWide === true;
  const aroundDriver = location.point ? [location.point] : [];
  const queryPoints =
    elsewhere === undefined ? aroundDriver : viewTooWide ? [] : [elsewhere.centre];
  const viewRadiusM = elsewhere?.radiusM;
  const nearbyHazards = useNearbyHazards(queryPoints, viewRadiusM ?? NEARBY_RADIUS_M, true);
  const nearbyCameras = useNearbyCameras(queryPoints, viewRadiusM ?? NEARBY_RADIUS_M, true);
  const nearbyCongestion = useNearbyCongestion(queryPoints, viewRadiusM ?? NEARBY_RADIUS_M, true);
  const nearbyParkingSpots = useNearbySafeParkingSpots(
    queryPoints,
    viewRadiusM ?? NEARBY_PARKING_RADIUS_M,
    true,
  );
  const nearbyFuel = useNearbyFuel(
    queryPoints[0],
    viewRadiusM ?? NEARBY_FUEL_RADIUS_M,
    MAP_FUEL_LIMIT,
    true,
  );
  const nearbyClosures = useNearbyClosures(
    queryPoints[0],
    viewRadiusM ?? NEARBY_CLOSURES_RADIUS_M,
    MAP_CLOSURES_LIMIT,
    true,
  );
  const drivingProfileId = useDrivingProfileId();
  const navigateToSpot = useNavigateToPlace(drivingProfileId);
  const myPlaces = useMyPlaces();
  // Places other drivers have made public, around the driver or the view, with the driver's own and their company's.
  const publicPlaces = usePublicPlaces(queryPoints[0], viewRadiusM ?? NEARBY_RADIUS_M);
  const allPlaces = useMemo(() => {
    const mine = new Set(myPlaces.places.map((p) => p.id));
    return [...myPlaces.places, ...(publicPlaces.data ?? []).filter((p) => !mine.has(p.id))];
  }, [myPlaces.places, publicPlaces.data]);
  const mapPlaces = useMemo(
    () => allPlaces.map((p) => ({ id: p.id, category: p.category, location: p.location })),
    [allPlaces],
  );
  const [selectedPlace, setSelectedPlace] = useState<SavedPlaceDto | undefined>(undefined);
  const [markingPlace, setMarkingPlace] = useState(false);
  const [selectedParkingId, setSelectedParkingId] = useState<string | undefined>(undefined);
  const selectedParking = nearbyParkingSpots.data?.find((s) => s.id === selectedParkingId);
  const [selectedFuelId, setSelectedFuelId] = useState<string | undefined>(undefined);
  const selectedFuel = nearbyFuel.data?.stations.find((s) => s.id === selectedFuelId);
  const [selectedClosureId, setSelectedClosureId] = useState<string | undefined>(undefined);
  const selectedClosure = nearbyClosures.data?.closures.find((c) => c.id === selectedClosureId);
  const [selectedHazardId, setSelectedHazardId] = useState<string | undefined>(undefined);
  // Which kinds of marker the map shows. All on until a driver turns something off to declutter; the choice is kept on the phone.
  const layers = useMapLayersStore((state) => state.layers);
  const setLayer = useMapLayersStore((state) => state.setLayer);
  const [layersOpen, setLayersOpen] = useState(false);
  // How tall the report buttons and "Where to?" sheet are, so the layers list can stop above them on any screen size.
  const [overlayHeight, setOverlayHeight] = useState(220);
  const showHazards = layers.hazards;
  const setShowHazards = (shown: boolean) => void setLayer('hazards', shown);
  const showTraffic = layers.traffic;
  const setShowTraffic = (shown: boolean) => void setLayer('traffic', shown);
  const showParking = layers.parking;
  const setShowParking = (shown: boolean) => void setLayer('parking', shown);
  const showCameras = layers.cameras;
  const setShowCameras = (shown: boolean) => void setLayer('cameras', shown);
  const showFuel = layers.fuel;
  const setShowFuel = (shown: boolean) => void setLayer('fuel', shown);
  const showClosures = layers.closures;
  const setShowClosures = (shown: boolean) => void setLayer('closures', shown);
  const [reportingCamera, setReportingCamera] = useState(false);
  // Parking and lay-bys are separate layers: a lay-by is a roadside stop nobody has checked suits a lorry.
  const showLaybys = layers.laybys;
  const setShowLaybys = (shown: boolean) => void setLayer('laybys', shown);
  const mapParkingSpots = useMemo(
    () =>
      (nearbyParkingSpots.data ?? [])
        .filter((s) => (s.kind === 'layby' ? showLaybys : showParking))
        .map((s) => ({ id: s.id, location: s.location, kind: s.kind })),
    [nearbyParkingSpots.data, showParking, showLaybys],
  );
  const mapFuelStations = useMemo(
    () => (nearbyFuel.data?.stations ?? []).map((s) => ({ id: s.id, location: s.location })),
    [nearbyFuel.data],
  );
  const mapClosures = useMemo(
    () =>
      (nearbyClosures.data?.closures ?? []).map((c) => ({
        id: c.id,
        location: c.location,
        kind: c.kind,
      })),
    [nearbyClosures.data],
  );
  // Cameras get their own markers, apart from hazards: the map-data ones near the driver or the view, and the ones drivers marked.
  const mapHazards = useMemo(
    () =>
      nearbyHazards.data
        ?.filter((h) => !isCameraType(h.type))
        .map((h) => ({
          id: h.id,
          type: h.type,
          location: h.location,
          measurement: h.measurement,
        })),
    [nearbyHazards.data],
  );
  const mapCameras = useMemo(
    () => cameraMarkers(nearbyCameras.data, nearbyHazards.data),
    [nearbyCameras.data, nearbyHazards.data],
  );
  // "Company vs personal" (design doc §5): outside an assigned job this is just absent, and the
  // map works exactly as Phase 1 — no job-shaped chrome for a driver who isn't on one.
  const currentJob = useCurrentJob();
  // M5.4: "Arrived at pickup?" / "Arrived?" once the driver's close enough to the job's next
  // stop — a confirm, never an automatic status change.
  useJobArrivalGeofence(currentJob.data, location.point);
  // P2-M6.1: the company's live map. Same position, same screen, only while the job is on the road.
  const navigating = useCurrentActiveTripStore((s) => s.trip !== undefined);
  useJobPositionReporting(currentJob.data, location.point, navigating);
  const sharing = currentJob.data ? isSharingPosition(currentJob.data.status, navigating) : false;
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // On its side the phone is under 400 dp tall, so the buttons make two columns and the report buttons and "Where to?" move to
  // the bottom left, leaving the map showing. Portrait is as it always was.
  const landscape = useLandscape();
  const { width: windowWidth } = useWindowDimensions();
  const [mapHeight, setMapHeight] = useState(0);
  const [buttonsWidth, setButtonsWidth] = useState(ROUND_BUTTON);

  const top = insets.top + 8;
  // First-trip redesign: a driver with no lorry yet gets one card, Set up my lorry, and Where to? starts the same steps until a
  // usual lorry is set. While the vehicles cannot be fetched (no signal) neither shows and Where to? opens Plan route as before.
  const vehicleProfiles = useVehicleProfiles();
  const usualId = useUsualVehicleStore((s) => s.profileId);
  const setupFirst = needsSetup(vehicleProfiles.data, usualId);
  const showSetupCard = vehicleProfiles.data?.length === 0;

  // The round buttons down the right. One column on a portrait phone; on its side as many as fit the map's height, filled right
  // to left, so none runs down behind the report buttons or off the bottom.
  const sideButtons: ReactElement[] = [
    <WeatherButton key="weather" point={location.point} />,
    <RoundButton
      key="recenter"
      icon="navigation-variant"
      label="Centre the map on me"
      active={following}
      onPress={() => mapRef.current?.recenter()}
      testID="recenter-button"
    />,
    <RoundButton
      key="parking"
      icon="parking"
      label="Nearby parking"
      onPress={() => router.push('/nearby-parking')}
      testID="nearby-parking-button"
    />,
    <RoundButton
      key="fuel"
      icon="gas-station"
      label="Nearby fuel"
      onPress={() => router.push('/nearby-fuel')}
      testID="nearby-fuel-button"
    />,
    <RoundButton
      key="mark"
      icon="map-marker-plus-outline"
      label="Mark a place here"
      onPress={() => setMarkingPlace(true)}
      testID="mark-place-button"
    />,
    <SosButton key="sos" point={location.point} />,
    <RoundButton
      key="layers"
      icon="layers-outline"
      label="Map layers"
      active={layersOpen}
      onPress={() => setLayersOpen((open) => !open)}
      testID="layers-button"
    />,
  ];
  // Clear of the buttons: the job card ends before them and the layers list sits beside them.
  const clearOfButtons = 16 + buttonsWidth + 12;

  return (
    <View style={styles.container} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
      <RouteMap
        ref={mapRef}
        origin={undefined}
        destination={undefined}
        currentPosition={location.point}
        followZoom={HOME_MAP_ZOOM}
        onFollowingChange={setFollowing}
        onViewChange={setMapView}
        hideRecenterButton
        hazards={showHazards ? mapHazards : undefined}
        onHazardPress={setSelectedHazardId}
        cameras={showCameras ? mapCameras : undefined}
        onCameraPress={setSelectedHazardId}
        onParkingSpotPress={setSelectedParkingId}
        places={mapPlaces}
        onPlacePress={(id) => setSelectedPlace(allPlaces.find((p) => p.id === id))}
        congestion={
          showTraffic
            ? nearbyCongestion.data?.map((c) => ({
                id: c.id,
                location: c.location,
                estimatedWaitMinutes: c.estimatedWaitMinutes,
              }))
            : undefined
        }
        parkingSpots={mapParkingSpots}
        fuelStations={showFuel ? mapFuelStations : undefined}
        onFuelStationPress={setSelectedFuelId}
        closures={showClosures ? mapClosures : undefined}
        onClosurePress={setSelectedClosureId}
      />

      {viewTooWide && (
        <View
          style={[styles.zoomHint, { bottom: overlayHeight + LAYERS_PANEL_GAP }]}
          pointerEvents="none"
        >
          <View style={styles.zoomHintCard}>
            <Text style={styles.zoomHintText} testID="zoom-hint">
              Zoom in to see hazards, cameras, traffic, parking, fuel and closures
            </Text>
          </View>
        </View>
      )}

      <ReportCameraSheet visible={reportingCamera} onClose={() => setReportingCamera(false)} />

      <MarkPlaceSheet
        visible={markingPlace}
        onClose={() => setMarkingPlace(false)}
        stopName={currentJob.data ? navigationTarget(currentJob.data)?.stop.name : undefined}
        companyId={myPlaces.markingCompanyId}
      />

      <PlaceSheet
        place={selectedPlace}
        onClose={() => setSelectedPlace(undefined)}
        onGo={(place) => navigateToSpot.mutate(place.location)}
        goDisabled={navigateToSpot.isPending || drivingProfileId === undefined}
        shareCompanyId={myPlaces.markingCompanyId}
      />

      <ParkingSpotDrawer
        spot={selectedParking}
        onClose={() => setSelectedParkingId(undefined)}
        onNavigate={(spot) => navigateToSpot.mutate(spot.location)}
        navigateDisabled={navigateToSpot.isPending || drivingProfileId === undefined}
      />

      <FuelStationDrawer
        station={selectedFuel}
        onClose={() => setSelectedFuelId(undefined)}
        onNavigate={(station) => navigateToSpot.mutate(station.location)}
        navigateDisabled={navigateToSpot.isPending || drivingProfileId === undefined}
      />

      <ClosureDrawer closure={selectedClosure} onClose={() => setSelectedClosureId(undefined)} />

      <HazardDetailDrawer
        hazardId={selectedHazardId}
        onClose={() => setSelectedHazardId(undefined)}
      />

      {/* The newest note from WagonWise about what has changed, once. Home only, so it never interrupts a drive. */}
      <WhatsNewCard />

      {/* Saved on the phone with no signal and not yet sent: say so, so the driver is not left wondering whether it counted. */}
      <WaitingForSignalNotice
        style={{
          position: 'absolute',
          left: 12,
          right: landscape ? clearOfButtons : 12,
          bottom: landscape ? overlayHeight + 8 : 84,
          zIndex: 40,
        }}
      />

      <View
        style={[styles.topRow, { top }, landscape && { right: clearOfButtons }]}
        pointerEvents="box-none"
      >
        <View style={styles.topLeft} pointerEvents="box-none">
          {showSetupCard && (
            // Left of the map's buttons, which stay where they are: moved below a card this tall they would reach the report buttons.
            <View style={[styles.setupCard, landscape && { marginRight: 0 }]}>
              <SetUpLorryCard
                compact={landscape}
                onPress={() => {
                  trackFlow('home_card_tapped');
                  router.push({ pathname: '/setup-lorry', params: { entry: 'home_card' } });
                }}
              />
            </View>
          )}
          {currentJob.data && (
            <JobCard
              title={`On job ${currentJob.data.reference}`}
              subtitle={jobSubtitle(currentJob.data)}
              onPress={() => router.push('/job')}
              testID="current-job-banner"
            />
          )}
          {!currentJob.data && <PausedCompanyNotice />}
          <NoSignalChip style={styles.sharingChip} />
          {sharing && (
            <View style={styles.sharingChip}>
              <PositionSharingChip />
            </View>
          )}
        </View>
      </View>

      <ButtonColumns
        buttons={sideButtons}
        availableHeight={landscape && mapHeight > 0 ? mapHeight - top - 12 : undefined}
        style={{ top: top + (currentJob.data && !landscape ? 92 : 0) }}
        onWidth={setButtonsWidth}
      />

      {layersOpen && (
        // Beside the buttons, not under them, and stopping above the report buttons and sheet: on a short phone the list ran
        // behind them and the bottom rows could not be reached. It scrolls when the space is too small for every row.
        <View
          style={[
            styles.layersArea,
            {
              top,
              right: clearOfButtons,
              bottom: landscape ? 12 : overlayHeight + LAYERS_PANEL_GAP,
            },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.layersPanel} testID="layers-panel">
            <ScrollView
              contentContainerStyle={styles.layersRows}
              showsVerticalScrollIndicator
              testID="layers-scroll"
            >
              <LayerRow
                label="Hazards"
                value={showHazards}
                onChange={setShowHazards}
                colors={colors}
              />
              <LayerRow
                label="Cameras"
                value={showCameras}
                onChange={setShowCameras}
                colors={colors}
              />
              <LayerRow
                label="Traffic"
                value={showTraffic}
                onChange={setShowTraffic}
                colors={colors}
              />
              <LayerRow
                label="Parking"
                value={showParking}
                onChange={setShowParking}
                colors={colors}
              />
              <LayerRow label="Fuel" value={showFuel} onChange={setShowFuel} colors={colors} />
              {showFuel && <FuelChoiceSwitch compact />}
              <LayerRow
                label="Lay-bys"
                value={showLaybys}
                onChange={setShowLaybys}
                colors={colors}
              />
              <LayerRow
                label="Road closures"
                value={showClosures}
                onChange={setShowClosures}
                colors={colors}
              />
            </ScrollView>
          </View>
        </View>
      )}

      <View
        style={[
          styles.overlay,
          landscape && [styles.overlayLandscape, { width: Math.min(460, windowWidth * 0.5) }],
        ]}
        pointerEvents="box-none"
        onLayout={(e) => setOverlayHeight(e.nativeEvent.layout.height)}
      >
        {location.status === 'denied' && (
          <>
            <Text style={styles.hint}>
              Location access is off. You can still plan a route, but the map won’t centre on you.
            </Text>
            <OpenSettingsButton />
          </>
        )}

        <View style={styles.reportButtonRow}>
          <ActionCard
            icon="alert"
            iconColor={ACTION_COLOURS.traffic}
            label="Traffic"
            onPress={() => router.push('/report-congestion')}
            testID="report-congestion-button"
          />
          <ActionCard
            icon="traffic-cone"
            iconColor={ACTION_COLOURS.hazard}
            label="Hazard"
            onPress={() => router.push('/report-hazard')}
            testID="report-hazard-button"
          />
          <ActionCard
            icon="parking"
            iconColor={ACTION_COLOURS.parking}
            label="Parking"
            onPress={() => router.push('/report-safe-parking-spot')}
            testID="report-parking-spot-button"
          />
          <ActionCard
            icon="camera-plus-outline"
            iconColor={ACTION_COLOURS.camera}
            label="Camera"
            onPress={() => setReportingCamera(true)}
            testID="report-camera-button"
          />
        </View>

        <View style={landscape ? undefined : styles.sheet}>
          {!landscape && <View style={styles.handle} />}
          <TouchableOpacity
            style={styles.planButton}
            onPress={() => router.push(setupFirst ? '/setup-lorry' : '/plan-route')}
            accessibilityRole="button"
            testID="plan-route-button"
          >
            <Icon name="navigation-variant" size={24} color={colors.textOnAccent} />
            <Text style={styles.planButtonText}>Where to?</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function LayerRow({
  label,
  value,
  onChange,
  colors,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  colors: ThemeColors;
}) {
  return (
    <View style={layerRowStyle.row}>
      <Text style={[layerRowStyle.label, { color: colors.text }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: colors.surfaceStrong }}
        accessibilityLabel={`Show ${label.toLowerCase()} on the map`}
      />
    </View>
  );
}

const layerRowStyle = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  label: { fontSize: 16, fontWeight: '600' },
});

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // Everything below floats over the map: lifted cards (white in light, slate in dark) so they stay
    // legible against the map's own imagery in either theme.
    topRow: {
      position: 'absolute',
      left: 16,
      right: 16,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
    },
    topLeft: { flex: 1 },
    sharingChip: { marginTop: 8 },
    // The right-hand buttons are 52 wide, 16 from the edge: the card stops 12 short of them.
    setupCard: { marginRight: 64, marginBottom: 8 },
    zoomHint: {
      position: 'absolute',
      left: 16,
      right: 16,
      alignItems: 'center',
    },
    zoomHintCard: { ...cardStyle(colors), paddingVertical: 8, paddingHorizontal: 14 },
    zoomHintText: { fontSize: 14, fontWeight: '600', color: colors.text },
    // Left of the round buttons (16 gutter + 52 button + 12 gap), top of the screen down to just above the bottom overlay.
    layersArea: {
      position: 'absolute',
      right: 16 + 52 + 12,
      alignItems: 'flex-end',
      justifyContent: 'flex-start',
    },
    layersPanel: {
      ...cardStyle(colors),
      flexShrink: 1,
      minWidth: 190,
    },
    layersRows: { padding: 14, gap: 12 },
    overlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: 16,
      paddingBottom: 12,
      gap: 12,
    },
    // On its side: a block at the bottom left (its width is set in the component), not a strip across the whole screen.
    overlayLandscape: { paddingBottom: 8, gap: 8 },
    hint: {
      fontSize: 14,
      color: '#FFFFFF',
      backgroundColor: 'rgba(11, 18, 32, 0.85)',
      padding: 10,
      borderRadius: 12,
      overflow: 'hidden',
    },
    reportButtonRow: {
      flexDirection: 'row',
      gap: 12,
    },
    sheet: {
      ...cardStyle(colors),
      // Edge to edge, like the mock: only the top corners are rounded.
      marginHorizontal: -16,
      marginBottom: -12,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 16,
      gap: 12,
      alignItems: 'stretch',
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.surfaceStrong,
    },
    planButton: {
      minHeight: 56,
      borderRadius: radius.card,
      backgroundColor: colors.accent,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 12,
    },
    planButtonText: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.textOnAccent,
    },
  });
}
