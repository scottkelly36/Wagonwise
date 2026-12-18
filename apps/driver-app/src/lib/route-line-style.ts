/**
 * How the route is drawn on the map. Widths grow with zoom, so the line stays easy to follow at
 * navigation zoom without covering the whole town when zoomed out. Every line has a darker or
 * lighter edge (a "casing") under it, so it stands out from roads, water and parks.
 */

/** Zoom level, then width in dp. MapLibre fills in the widths between. */
export const CORE_WIDTHS: readonly (readonly [zoom: number, width: number])[] = [
  [8, 5],
  [12, 7],
  [15, 11],
  [17, 14],
  [19, 20],
];

/** How much wider the casing is than the line on top of it (both sides together). */
export const CASING_EXTRA = 5;

function widthByZoom(extra: number) {
  const stops = CORE_WIDTHS.flatMap(([zoom, width]) => [zoom, width + extra]);
  // MapLibre's style expression; its own types do not describe the spread form.
  return ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as number;
}

export const ROUTE_LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const;

/** The line being driven. Violet, not blue: blue read as a river against the map's water. */
export const ROUTE_CORE_PAINT = { 'line-color': '#8B5CF6', 'line-width': widthByZoom(0) };
export const ROUTE_CASING_PAINT = {
  'line-color': '#2E1065',
  'line-width': widthByZoom(CASING_EXTRA),
};

/** Traffic sits on top of the route and fills it, leaving the casing showing. */
export const CONGESTION_PAINT_WIDTH = widthByZoom(0);

/** A route being offered instead, or one of several to choose from: a little thinner than the
 *  driven line, with a white edge. */
export function otherRoutePaint(colour: string) {
  return { 'line-color': colour, 'line-width': widthByZoom(-1) };
}
export const OTHER_ROUTE_CASING_PAINT = {
  'line-color': '#FFFFFF',
  'line-width': widthByZoom(CASING_EXTRA - 1),
};
