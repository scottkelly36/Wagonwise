import type { ManeuverDto } from '@wagonwise/contracts/routing';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useLandscape } from '../hooks/use-landscape';
import { MANEUVER_ICONS } from '../lib/maneuver-icons';
import { LANES_FROM_M, ordinal, roadLabel } from '../lib/turn-card';
import type { UpcomingTurn } from '../lib/turn-guidance';
import { shortDistance } from '../lib/uk-distance';
import { useMeasureUnitsStore } from '../state/measure-units-store';
import { radius } from '../theme/tokens';
import { LaneStrip } from './guidance/lane-strip';
import { RoundaboutSign } from './guidance/roundabout-sign';
import { Icon } from './ui/icon';

interface Props {
  readonly next: UpcomingTurn | undefined;
  readonly offRoute: boolean;
  readonly muted: boolean;
  readonly replanning: boolean;
  readonly replanFailed: boolean;
  readonly onToggleMute: () => void;
  readonly onReplan: () => void;
}

// The card floats on the map, which does not change with the app's theme, so it has its own fixed colours: dark enough to
// carry white text in daylight, and amber for the exit number, which has to be found in a glance.
const CARD = '#0E1B33';
const LANE_BAND = '#1B2C4D';
const WHITE = '#FFFFFF';
const SOFT = '#C3D0E6';
const AMBER = '#FFC247';
const DANGER = '#FF9B9B';

/** Sizes upright, and on its side, where the screen is under 400 dp tall and the card must leave the map its room. */
const SIZES = {
  portrait: { sign: 72, distance: 40, title: 22, lane: 40 },
  landscape: { sign: 52, distance: 30, title: 18, lane: 30 },
} as const;

function Sign({ maneuver, size }: { readonly maneuver: ManeuverDto; readonly size: number }) {
  if (maneuver.kind === 'roundabout') {
    return (
      <RoundaboutSign
        exit={maneuver.roundaboutExit}
        turnDeg={maneuver.roundaboutTurnDeg}
        size={size}
        color={WHITE}
        exitColor={AMBER}
      />
    );
  }
  return <Icon name={MANEUVER_ICONS[maneuver.kind]} size={size} color={WHITE} />;
}

/**
 * The turn card at the top of the trip screen, made to be read in a glance: a big arrow (or the roundabout with its exit),
 * the distance in big figures, the road, and the lanes where the map has them; or, once the driver has left the route, a
 * "Re-plan from here" button. A tap-only button: a new route is never chosen for the driver.
 */
export function TurnBanner({
  next,
  offRoute,
  muted,
  replanning,
  replanFailed,
  onToggleMute,
  onReplan,
}: Props) {
  const distanceUnit = useMeasureUnitsStore((s) => s.distance);
  const landscape = useLandscape();
  const size = landscape ? SIZES.landscape : SIZES.portrait;
  if (!next && !offRoute) return null;

  const mute = (
    <TouchableOpacity
      onPress={onToggleMute}
      accessibilityRole="button"
      accessibilityLabel={muted ? 'Turn voice off. Tap to turn on' : 'Turn voice on. Tap to mute'}
      style={styles.mute}
      testID="turn-mute-button"
    >
      <Icon name={muted ? 'volume-off' : 'volume-high'} size={26} color={SOFT} />
    </TouchableOpacity>
  );

  if (offRoute) {
    return (
      <View style={[styles.card, styles.row]} testID="turn-banner-off-route">
        <Icon name="map-marker-question-outline" size={38} color={AMBER} />
        <View style={styles.body}>
          <Text style={[styles.title, { fontSize: size.title }]}>You’ve left the route</Text>
          {replanFailed && <Text style={styles.error}>Couldn’t plan a new route. Try again.</Text>}
        </View>
        <TouchableOpacity
          style={[styles.replan, replanning && styles.disabled]}
          disabled={replanning}
          onPress={onReplan}
          testID="replan-button"
        >
          {replanning ? (
            <ActivityIndicator color={CARD} />
          ) : (
            <Text style={styles.replanText}>Re-plan from here</Text>
          )}
        </TouchableOpacity>
        {mute}
      </View>
    );
  }

  if (!next) return null;
  const { maneuver, distanceM, onRoundabout, then } = next;
  const road = roadLabel(maneuver.streetNames);
  const exit = maneuver.kind === 'roundabout' ? maneuver.roundaboutExit : undefined;
  const lanes =
    !onRoundabout && distanceM <= LANES_FROM_M && maneuver.lanes?.length
      ? maneuver.lanes
      : undefined;
  const distance = shortDistance(distanceM, distanceUnit);

  return (
    <View style={styles.stack} pointerEvents="box-none">
      <View style={styles.card} testID="turn-banner">
        <View style={styles.row}>
          <Sign maneuver={maneuver} size={size.sign} />
          <View style={styles.body}>
            <View style={styles.distanceLine}>
              <Text
                style={[
                  styles.distance,
                  { fontSize: size.distance, lineHeight: size.distance * 1.15 },
                ]}
                numberOfLines={1}
                testID="turn-distance"
              >
                {distance}
              </Text>
              {exit !== undefined && (
                <Text style={styles.exit} numberOfLines={1} testID="turn-exit">
                  {onRoundabout ? `to ${ordinal(exit)} exit` : `${ordinal(exit)} exit`}
                </Text>
              )}
            </View>
            <View style={styles.roadLine}>
              <Text
                style={[styles.title, { fontSize: size.title }]}
                numberOfLines={landscape ? 1 : 2}
                testID="turn-road"
              >
                {road.title ?? maneuver.text}
              </Text>
              {road.refs.map((ref) => (
                <Text key={ref} style={styles.ref}>
                  {ref}
                </Text>
              ))}
            </View>
          </View>
          {/* On its side the card is wide and short, so the lanes go alongside instead of underneath. */}
          {landscape && lanes && <LaneStrip lanes={lanes} height={size.lane} />}
          {mute}
        </View>
        {!landscape && lanes && (
          <View style={styles.laneBand}>
            <LaneStrip lanes={lanes} height={size.lane} />
          </View>
        )}
      </View>
      {then && (
        <View style={styles.then} testID="turn-then" accessibilityLabel={`Then ${then.text}`}>
          <Text style={styles.thenText}>Then</Text>
          <Sign maneuver={then} size={28} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { alignItems: 'flex-start', gap: 4 },
  card: {
    alignSelf: 'stretch',
    backgroundColor: CARD,
    borderRadius: radius.sheet,
    overflow: 'hidden',
    shadowColor: '#0B1220',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 6,
  },
  body: { flex: 1 },
  distanceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  distance: { fontWeight: '900', color: WHITE, fontVariant: ['tabular-nums'] },
  exit: { flexShrink: 1, fontSize: 20, fontWeight: '900', color: AMBER },
  roadLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8 },
  title: { flexShrink: 1, fontWeight: '700', color: WHITE },
  ref: {
    fontSize: 14,
    fontWeight: '800',
    color: WHITE,
    borderWidth: 1.5,
    borderColor: SOFT,
    borderRadius: 6,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
  laneBand: { backgroundColor: LANE_BAND, paddingVertical: 6 },
  then: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: CARD,
    borderRadius: 14,
    paddingVertical: 4,
    paddingHorizontal: 12,
    elevation: 4,
  },
  thenText: { fontSize: 16, fontWeight: '800', color: SOFT },
  error: { fontSize: 14, color: DANGER },
  mute: { width: 40, height: 48, justifyContent: 'center', alignItems: 'center' },
  replan: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: AMBER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  replanText: { fontSize: 16, fontWeight: '800', color: CARD },
  disabled: { opacity: 0.5 },
});
