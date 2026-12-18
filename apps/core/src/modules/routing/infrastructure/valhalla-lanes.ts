import type { GeoPoint } from '../domain/geo.js';
import type { LaneJunction } from '../domain/lanes.js';
import type { Lane, LaneArrow } from '../domain/maneuver.js';

/**
 * Lanes along a route. Valhalla only reports them in its OSRM-compatible output, not in the format the route is asked for in,
 * so the chosen road is walked once more with `/trace_route` in that format. An extra: any failure means no lanes, never a
 * failed route.
 */

/** Valhalla refuses a trace over 200 km or 16,000 points (`service_limits.trace`), so a long route is walked in pieces. */
const MAX_PIECE_M = 150_000;
const MAX_PIECE_POINTS = 15_000;

const TIMEOUT_MS = 10_000;

const METRES_PER_DEGREE = 111_320;

interface OsrmLane {
  readonly indications?: readonly string[];
  readonly valid?: boolean;
  readonly valid_indication?: string;
}

interface OsrmIntersection {
  readonly location?: readonly [number, number];
  readonly lanes?: readonly OsrmLane[];
}

interface OsrmTraceResponse {
  readonly matchings?: readonly {
    readonly legs?: readonly {
      readonly steps?: readonly { readonly intersections?: readonly OsrmIntersection[] }[];
    }[];
  }[];
}

const ARROWS: Readonly<Record<string, LaneArrow>> = {
  'sharp left': 'sharp_left',
  left: 'left',
  'slight left': 'slight_left',
  straight: 'straight',
  'slight right': 'slight_right',
  right: 'right',
  'sharp right': 'sharp_right',
  uturn: 'u_turn',
  'merge to left': 'merge_left',
  'merge to right': 'merge_right',
};

function toLane(lane: OsrmLane): Lane {
  const arrows = (lane.indications ?? []).flatMap((i) => {
    const arrow = ARROWS[i];
    return arrow === undefined ? [] : [arrow];
  });
  if (lane.valid !== true) return { arrows };
  const use = ARROWS[lane.valid_indication ?? ''] ?? arrows[0];
  return use === undefined ? { arrows } : { arrows, use };
}

export function laneJunctionsOf(response: unknown): LaneJunction[] {
  const matchings = (response as OsrmTraceResponse).matchings ?? [];
  return matchings
    .flatMap((m) => m.legs ?? [])
    .flatMap((l) => l.steps ?? [])
    .flatMap((s) => s.intersections ?? [])
    .flatMap((i) =>
      i.location === undefined || i.lanes === undefined
        ? []
        : [{ location: { lon: i.location[0], lat: i.location[1] }, lanes: i.lanes.map(toLane) }],
    );
}

/** The route cut into pieces the engine will trace, each starting where the one before ended. */
export function piecesOf(
  line: readonly GeoPoint[],
  maxM = MAX_PIECE_M,
  maxPoints = MAX_PIECE_POINTS,
): GeoPoint[][] {
  const pieces: GeoPoint[][] = [];
  let piece: GeoPoint[] = [];
  let lengthM = 0;
  for (const point of line) {
    const previous = piece[piece.length - 1];
    if (previous) {
      const stepM = Math.hypot(
        (point.lat - previous.lat) * METRES_PER_DEGREE,
        (point.lon - previous.lon) * METRES_PER_DEGREE * Math.cos((previous.lat * Math.PI) / 180),
      );
      if (piece.length > 1 && (lengthM + stepM > maxM || piece.length >= maxPoints)) {
        pieces.push(piece);
        piece = [previous];
        lengthM = 0;
      }
      lengthM += stepM;
    }
    piece.push(point);
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

export async function fetchLaneJunctions(
  baseUrl: string,
  line: readonly GeoPoint[],
  costing: Record<string, unknown>,
): Promise<LaneJunction[]> {
  const perPiece = await Promise.all(
    piecesOf(line).map(async (piece) => {
      try {
        const response = await fetch(`${baseUrl}/trace_route`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            shape: piece.map((p) => ({ lat: p.lat, lon: p.lon })),
            shape_match: 'walk_or_snap',
            format: 'osrm',
            ...costing,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        return response.ok ? laneJunctionsOf(await response.json()) : [];
      } catch {
        return [];
      }
    }),
  );
  return perPiece.flat();
}
