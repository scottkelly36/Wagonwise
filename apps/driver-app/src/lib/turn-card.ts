/** The words on the turn card, short enough to read at a glance. */

/** UK road numbers as they are signed: M6, A1(M), A69, B6305. */
const ROAD_NUMBER = /^[ABM]\d{1,4}(\(M\))?$/;
/** European route numbers are in the map data but not on British signs. */
const EUROPEAN_NUMBER = /^E ?\d+$/;

export interface RoadLabel {
  /** The road's name, or its number when that is all there is. */
  readonly title: string | undefined;
  /** Road numbers to show as badges beside a name. */
  readonly refs: readonly string[];
}

export function roadLabel(streetNames: readonly string[]): RoadLabel {
  const signed = streetNames.filter((n) => !EUROPEAN_NUMBER.test(n));
  const name = signed.find((n) => !ROAD_NUMBER.test(n));
  const refs = signed.filter((n) => ROAD_NUMBER.test(n));
  if (name !== undefined) return { title: name, refs };
  return { title: refs[0], refs: refs.slice(1) };
}

/** 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Lanes are shown from this far out: any earlier and the junction cannot be seen yet. */
export const LANES_FROM_M = 800;
