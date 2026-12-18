import { describe, expect, it } from 'vitest';
import { laneJunctionsOf, piecesOf } from './valhalla-lanes.js';

describe('reading lanes from the OSRM-format trace', () => {
  // The shape of a real answer from the local router, 2026-12-17.
  const response = {
    matchings: [
      {
        legs: [
          {
            steps: [
              {
                intersections: [
                  { location: [-1.9, 54.9], bearings: [1, 2] },
                  {
                    location: [-1.943099, 54.970338],
                    lanes: [
                      {
                        indications: ['straight', 'right'],
                        valid_indication: 'straight',
                        valid: true,
                        active: true,
                      },
                      { indications: ['slight left'], valid: false },
                      { indications: ['none'], valid: false },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it('keeps each intersection that has lanes, in our own words', () => {
    expect(laneJunctionsOf(response)).toEqual([
      {
        location: { lat: 54.970338, lon: -1.943099 },
        lanes: [
          { arrows: ['straight', 'right'], use: 'straight' },
          { arrows: ['slight_left'] },
          { arrows: [] },
        ],
      },
    ]);
  });

  it('gives nothing for an error answer', () => {
    expect(laneJunctionsOf({ code: 'NoMatch' })).toEqual([]);
  });
});

describe('cutting a long route into pieces the engine will trace', () => {
  // About 1.1 km between points.
  const line = Array.from({ length: 10 }, (_, i) => ({ lat: 54 + i * 0.01, lon: -1.6 }));

  it('leaves a short route whole', () => {
    expect(piecesOf(line)).toEqual([line]);
  });

  it('cuts by distance, each piece starting where the one before ended', () => {
    const pieces = piecesOf(line, 3_500);
    expect(pieces.map((p) => p.length)).toEqual([4, 4, 4]);
    expect(pieces[1]?.[0]).toEqual(pieces[0]?.at(-1));
    expect(pieces.at(-1)?.at(-1)).toEqual(line.at(-1));
  });

  it('cuts by number of points', () => {
    expect(piecesOf(line, 1_000_000, 5).map((p) => p.length)).toEqual([5, 5, 2]);
  });
});
