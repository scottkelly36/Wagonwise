import type { GeoPoint } from './geo.js';
import type { Maneuver, ManeuverKind } from './maneuver.js';

/**
 * Lane guidance: which painted arrows each lane has at a junction, and which lanes to be in. Drawn only where the map data
 * has the arrows painted on the road (OpenStreetMap's `turn:lanes`), which is a minority of junctions.
 */
export const LANE_ARROWS = [
  'sharp_left',
  'left',
  'slight_left',
  'straight',
  'slight_right',
  'right',
  'sharp_right',
  'u_turn',
  'merge_left',
  'merge_right',
] as const;

export type LaneArrow = (typeof LANE_ARROWS)[number];

export interface Lane {
  /** The arrows painted in this lane, left to right across the road. Empty for a lane with none. */
  readonly arrows: readonly LaneArrow[];
  /** Present when this is a lane to be in: which of its arrows the driver is following. */
  readonly use?: LaneArrow | undefined;
}

/** A point on the route where the engine knows the lanes of the road coming into it. */
export interface LaneJunction {
  readonly location: GeoPoint;
  readonly lanes: readonly Lane[];
}

/** How far before a step its lanes can be. A roundabout's are on the road coming up to it, a little short of the ring. */
const LOOK_BACK_M = 30;
const ROUNDABOUT_LOOK_BACK_M = 60;
/** ...and how far past it, for a junction recorded just after the step begins. */
const LOOK_AHEAD_M = 5;
/** A junction further than this from the route's line is not on it. */
const ON_LINE_M = 8;

/** The road's direction is measured over this stretch before and after a roundabout, clear of the splay at its mouth. */
const BEARING_FROM_M = 20;
const BEARING_TO_M = 60;

/** Within this of straight on is "ahead"; between the two side angles is left or right; beyond the last is back on itself.
 *  In between, the exit could be painted either way, so no lane is picked. */
const AHEAD_MAX_DEG = 30;
const SIDE_MIN_DEG = 50;
const SIDE_MAX_DEG = 145;
const BACK_MIN_DEG = 155;

/** Steps that never carry lanes: nothing is shown or said for them. */
const NO_LANES: ReadonlySet<ManeuverKind> = new Set([
  'depart',
  'arrive',
  'straight',
  'roundabout_exit',
  'ferry',
]);

const METRES_PER_DEGREE = 111_320;

function metresBetween(a: GeoPoint, b: GeoPoint): number {
  const east = (b.lon - a.lon) * METRES_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  const north = (b.lat - a.lat) * METRES_PER_DEGREE;
  return Math.hypot(east, north);
}

/** Distance along the line to each of its points. */
function offsetsOf(line: readonly GeoPoint[]): number[] {
  const offsets = [0];
  for (let i = 1; i < line.length; i++) {
    offsets.push((offsets[i - 1] ?? 0) + metresBetween(line[i - 1]!, line[i]!));
  }
  return offsets;
}

function pointAt(
  line: readonly GeoPoint[],
  offsets: readonly number[],
  metres: number,
): GeoPoint | undefined {
  const next = offsets.findIndex((o) => o >= metres);
  if (next <= 0) return line[next === 0 ? 0 : line.length - 1];
  const a = line[next - 1]!;
  const b = line[next]!;
  const span = (offsets[next] ?? 0) - (offsets[next - 1] ?? 0);
  const share = span === 0 ? 0 : (metres - (offsets[next - 1] ?? 0)) / span;
  return { lat: a.lat + (b.lat - a.lat) * share, lon: a.lon + (b.lon - a.lon) * share };
}

/** Compass bearing from `a` to `b`, or undefined when they are too close for it to mean anything. */
function bearing(a: GeoPoint, b: GeoPoint): number | undefined {
  if (metresBetween(a, b) < 3) return undefined;
  const east = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180);
  const north = b.lat - a.lat;
  return (Math.atan2(east, north) * 180) / Math.PI;
}

/** The stretch of the line between two distances along it, as a bearing. Falls back to what there is near the route's ends. */
function bearingOver(
  line: readonly GeoPoint[],
  offsets: readonly number[],
  fromM: number,
  toM: number,
): number | undefined {
  const end = offsets[offsets.length - 1] ?? 0;
  const a = pointAt(line, offsets, Math.max(0, fromM));
  const b = pointAt(line, offsets, Math.min(end, toM));
  return a && b ? bearing(a, b) : undefined;
}

/**
 * How far the way out of a roundabout turns from the way in, in degrees: 0 is straight on, negative to the left, positive to
 * the right. Undefined when the route is too short either side to tell.
 */
function roundaboutTurnDeg(
  line: readonly GeoPoint[],
  offsets: readonly number[],
  entryM: number,
  exitM: number,
): number | undefined {
  const inbound = bearingOver(line, offsets, entryM - BEARING_TO_M, entryM - BEARING_FROM_M);
  const outbound = bearingOver(line, offsets, exitM + BEARING_FROM_M, exitM + BEARING_TO_M);
  if (inbound === undefined || outbound === undefined) return undefined;
  const turn = ((((outbound - inbound) % 360) + 540) % 360) - 180;
  return Math.round(turn);
}

const LEFT: readonly LaneArrow[] = ['left', 'slight_left', 'sharp_left'];
const RIGHT: readonly LaneArrow[] = ['right', 'slight_right', 'sharp_right'];

/** The arrows that lead out of a roundabout this way, best first. */
function arrowsFor(turnDeg: number): readonly LaneArrow[] | undefined {
  const size = Math.abs(turnDeg);
  if (size <= AHEAD_MAX_DEG) return ['straight'];
  if (size >= BACK_MIN_DEG) return ['u_turn', ...RIGHT];
  if (size >= SIDE_MIN_DEG && size <= SIDE_MAX_DEG) return turnDeg < 0 ? LEFT : RIGHT;
  return undefined;
}

/** Lanes are only worth showing when some are right and some are not. */
function worthShowing(lanes: readonly Lane[]): readonly Lane[] | undefined {
  const usable = lanes.filter((l) => l.use !== undefined).length;
  return usable > 0 && usable < lanes.length ? lanes : undefined;
}

/**
 * The lanes to be in at a roundabout, from the arrows and the way the driver leaves it. The engine's own answer is not used
 * here: it goes by the movement onto the ring, and marks a straight-on lane as right for a left exit (seen on the live
 * router, 2026-12-17).
 */
function lanesAtRoundabout(lanes: readonly Lane[], turnDeg: number): readonly Lane[] | undefined {
  const wanted = arrowsFor(turnDeg);
  if (wanted === undefined) return undefined;
  return worthShowing(
    lanes.map(({ arrows }) => {
      const use = wanted.find((a) => arrows.includes(a));
      return use === undefined ? { arrows } : { arrows, use };
    }),
  );
}

interface PlacedJunction {
  readonly offsetM: number;
  readonly lanes: readonly Lane[];
}

/** Where each junction is along the line. The engine lists them in route order, so the search only ever goes forward, which
 *  keeps a route that crosses itself from putting one on the wrong pass. */
function placed(
  line: readonly GeoPoint[],
  offsets: readonly number[],
  junctions: readonly LaneJunction[],
): PlacedJunction[] {
  const out: PlacedJunction[] = [];
  let from = 0;
  for (const junction of junctions) {
    for (let i = from; i < line.length; i++) {
      if (metresBetween(line[i]!, junction.location) > ON_LINE_M) continue;
      out.push({ offsetM: offsets[i] ?? 0, lanes: junction.lanes });
      from = i;
      break;
    }
  }
  return out;
}

/**
 * Adds to each step what the driver needs to be in the right place for it: the lanes, where the map has them, and for a
 * roundabout, which way the exit points (for the picture on the turn card).
 */
export function withGuidanceDetail(
  maneuvers: readonly Maneuver[],
  line: readonly GeoPoint[],
  junctions: readonly LaneJunction[],
): Maneuver[] {
  const offsets = offsetsOf(line);
  const at = (m: Maneuver | undefined): number | undefined =>
    m === undefined ? undefined : offsets[m.beginShapeIndex];
  const onRoute = placed(line, offsets, junctions);

  return maneuvers.map((maneuver, i) => {
    const startM = at(maneuver);
    if (startM === undefined || NO_LANES.has(maneuver.kind)) return maneuver;

    const roundabout = maneuver.kind === 'roundabout';
    const exit = roundabout
      ? maneuvers.slice(i + 1).find((m) => m.kind === 'roundabout_exit')
      : undefined;
    const exitM = at(exit);
    const turnDeg =
      exitM === undefined ? undefined : roundaboutTurnDeg(line, offsets, startM, exitM);

    const previousM = at(maneuvers[i - 1]) ?? -Infinity;
    const fromM = Math.max(
      previousM + 1,
      startM - (roundabout ? ROUNDABOUT_LOOK_BACK_M : LOOK_BACK_M),
    );
    const junction = onRoute.findLast(
      (j) => j.offsetM >= fromM && j.offsetM <= startM + LOOK_AHEAD_M,
    );
    const lanes =
      junction === undefined
        ? undefined
        : roundabout
          ? turnDeg === undefined
            ? undefined
            : lanesAtRoundabout(junction.lanes, turnDeg)
          : worthShowing(junction.lanes);

    return {
      ...maneuver,
      ...(turnDeg === undefined ? {} : { roundaboutTurnDeg: turnDeg }),
      ...(lanes === undefined ? {} : { lanes }),
    };
  });
}
