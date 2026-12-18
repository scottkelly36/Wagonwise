import {
  CASING_EXTRA,
  CONGESTION_PAINT_WIDTH,
  CORE_WIDTHS,
  OTHER_ROUTE_CASING_PAINT,
  otherRoutePaint,
  ROUTE_CASING_PAINT,
  ROUTE_CORE_PAINT,
  ROUTE_LINE_LAYOUT,
} from './route-line-style';

/** The widths out of an `interpolate` expression, keyed by zoom. */
function stopsOf(expression: unknown): [number, number][] {
  const [, , , ...rest] = expression as unknown[];
  const stops: [number, number][] = [];
  for (let i = 0; i < rest.length; i += 2) stops.push([rest[i] as number, rest[i + 1] as number]);
  return stops;
}

describe('route line style', () => {
  it('is much thicker than the old 4 dp line at navigation zoom', () => {
    const atNavZoom = stopsOf(ROUTE_CORE_PAINT['line-width']).filter(([zoom]) => zoom >= 15);

    expect(atNavZoom.length).toBeGreaterThan(0);
    expect(atNavZoom.every(([, width]) => width >= 10)).toBe(true);
  });

  it('only gets wider as the map zooms in', () => {
    const widths = CORE_WIDTHS.map(([, width]) => width);

    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  it('has a casing showing around the line at every zoom', () => {
    const core = stopsOf(ROUTE_CORE_PAINT['line-width']);
    const casing = stopsOf(ROUTE_CASING_PAINT['line-width']);

    expect(casing).toEqual(core.map(([zoom, width]) => [zoom, width + CASING_EXTRA]));
  });

  it('keeps the traffic colours inside the casing', () => {
    expect(CONGESTION_PAINT_WIDTH).toEqual(ROUTE_CORE_PAINT['line-width']);
  });

  it('draws other routes thinner than the driven one, with a casing of their own', () => {
    const driven = stopsOf(ROUTE_CORE_PAINT['line-width']);
    const other = stopsOf(otherRoutePaint('#34D399')['line-width']);
    const otherCasing = stopsOf(OTHER_ROUTE_CASING_PAINT['line-width']);

    other.forEach(([, width], i) => {
      expect(width).toBeLessThan(driven[i]![1]);
      expect(otherCasing[i]![1]).toBeGreaterThan(width);
    });
  });

  it('rounds the ends and corners', () => {
    expect(ROUTE_LINE_LAYOUT).toEqual({ 'line-cap': 'round', 'line-join': 'round' });
  });
});
