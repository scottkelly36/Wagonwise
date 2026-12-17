import { describe, expect, it } from 'vitest';
import type { GeoPoint } from './geo.js';
import { withGuidanceDetail, type Lane, type LaneJunction } from './lanes.js';
import type { Maneuver, ManeuverKind } from './maneuver.js';

const M = 111_320;
const ORIGIN: GeoPoint = { lat: 55, lon: -1.6 };

/** A point this many metres east and north of the start. */
function at(east: number, north: number): GeoPoint {
  return {
    lat: ORIGIN.lat + north / M,
    lon: ORIGIN.lon + east / (M * Math.cos((ORIGIN.lat * Math.PI) / 180)),
  };
}

/** A road heading north to a junction at 200 m, then leaving in the direction of `turnDeg`, with a point every 10 m. */
function junctionLine(turnDeg: number): GeoPoint[] {
  const line: GeoPoint[] = [];
  for (let d = 0; d <= 200; d += 10) line.push(at(0, d));
  const radians = (turnDeg * Math.PI) / 180;
  for (let d = 10; d <= 200; d += 10) {
    line.push(at(d * Math.sin(radians), 200 + d * Math.cos(radians)));
  }
  return line;
}

function step(kind: ManeuverKind, beginShapeIndex: number, extra?: Partial<Maneuver>): Maneuver {
  return {
    kind,
    text: kind,
    speech: kind,
    streetNames: [],
    lengthM: 100,
    beginShapeIndex,
    ...extra,
  };
}

/** Into a roundabout at 200 m (index 20) and straight back out of it. */
const roundabout = [
  step('depart', 0),
  step('roundabout', 20, { roundaboutExit: 2 }),
  step('roundabout_exit', 20),
  step('arrive', 40),
];

const junction = (metresNorth: number, lanes: readonly Lane[]): LaneJunction => ({
  location: at(0, metresNorth),
  lanes,
});

const painted: Lane[] = [{ arrows: ['left'] }, { arrows: ['straight', 'right'] }];

const laneText = (lanes: readonly Lane[] | undefined) =>
  lanes?.map((l) => `${l.arrows.join('+')}${l.use ? `>${l.use}` : ''}`);

describe('which way a roundabout exit points', () => {
  it.each([
    [-90, -90],
    [0, 0],
    [90, 90],
  ])('turning %i degrees', (turnDeg, expected) => {
    const [, entry] = withGuidanceDetail(roundabout, junctionLine(turnDeg), []);
    expect(entry?.roundaboutTurnDeg).toBe(expected);
  });

  it('is left out when the route starts on the roundabout’s doorstep', () => {
    const steps = [step('roundabout', 0), step('roundabout_exit', 0), step('arrive', 20)];
    const [entry] = withGuidanceDetail(steps, junctionLine(0).slice(20), []);
    expect(entry?.roundaboutTurnDeg).toBeUndefined();
  });

  it('is left out when there is no exit step', () => {
    const [, entry] = withGuidanceDetail(
      [step('depart', 0), step('roundabout', 20), step('arrive', 40)],
      junctionLine(0),
      [],
    );
    expect(entry?.roundaboutTurnDeg).toBeUndefined();
  });
});

describe('lanes at a roundabout', () => {
  const lanesFor = (turnDeg: number, lanes: readonly Lane[] = painted) =>
    laneText(
      withGuidanceDetail(roundabout, junctionLine(turnDeg), [junction(180, lanes)])[1]?.lanes,
    );

  it('picks the lane whose arrow points to the exit', () => {
    expect(lanesFor(-90)).toEqual(['left>left', 'straight+right']);
    expect(lanesFor(0)).toEqual(['left', 'straight+right>straight']);
    expect(lanesFor(90)).toEqual(['left', 'straight+right>right']);
  });

  it('ignores the engine’s own marking, which goes by the movement onto the ring', () => {
    const fromEngine: Lane[] = [
      { arrows: ['left', 'straight'], use: 'straight' },
      { arrows: ['straight'], use: 'straight' },
      { arrows: ['straight'], use: 'straight' },
    ];
    expect(lanesFor(-90, fromEngine)).toEqual(['left+straight>left', 'straight', 'straight']);
  });

  it('shows nothing when the exit is between two directions', () => {
    expect(lanesFor(40)).toBeUndefined();
  });

  it('shows nothing when no lane has an arrow that way', () => {
    expect(lanesFor(90, [{ arrows: ['left'] }, { arrows: ['straight'] }])).toBeUndefined();
  });

  it('shows nothing when every lane would do', () => {
    expect(lanesFor(0, [{ arrows: ['straight'] }, { arrows: ['straight'] }])).toBeUndefined();
  });
});

describe('lanes at other junctions', () => {
  const lanes: Lane[] = [{ arrows: ['left'], use: 'left' }, { arrows: ['straight'] }];
  const turn = [step('depart', 0), step('left', 20), step('arrive', 40)];

  it('uses the lanes of the junction the step is at', () => {
    const [, left] = withGuidanceDetail(turn, junctionLine(-90), [junction(200, lanes)]);
    expect(laneText(left?.lanes)).toEqual(['left>left', 'straight']);
  });

  it('ignores a junction well short of the step', () => {
    const [, left] = withGuidanceDetail(turn, junctionLine(-90), [junction(100, lanes)]);
    expect(left?.lanes).toBeUndefined();
  });

  it('ignores a junction that is not on the route', () => {
    const off: LaneJunction = { location: at(40, 190), lanes };
    const [, left] = withGuidanceDetail(turn, junctionLine(-90), [off]);
    expect(left?.lanes).toBeUndefined();
  });

  it('gives a junction to one step only', () => {
    const steps = [step('depart', 0), step('right', 19), step('left', 20), step('arrive', 40)];
    const [, first, second] = withGuidanceDetail(steps, junctionLine(-90), [junction(190, lanes)]);
    expect(first?.lanes).toBeDefined();
    expect(second?.lanes).toBeUndefined();
  });

  it('leaves the steps alone when the map has no lanes', () => {
    expect(withGuidanceDetail(turn, junctionLine(-90), [])).toEqual(turn);
  });
});
