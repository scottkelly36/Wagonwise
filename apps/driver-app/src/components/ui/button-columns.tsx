import type { ReactElement } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** The round buttons down the map's edge are 52 wide with 12 between them. */
export const ROUND_BUTTON = 52;
export const ROUND_BUTTON_GAP = 12;

/**
 * Splits buttons into columns no taller than `availableHeight`, as evenly as it can (7 buttons where 4 fit go 4 and 3). With no
 * height yet, or room for all of them, there is one column.
 */
export function splitIntoColumns<T>(
  items: readonly T[],
  availableHeight: number | undefined,
): T[][] {
  if (items.length === 0) return [];
  const fit =
    availableHeight === undefined || availableHeight <= 0
      ? items.length
      : Math.max(
          1,
          Math.floor((availableHeight + ROUND_BUTTON_GAP) / (ROUND_BUTTON + ROUND_BUTTON_GAP)),
        );
  const columns = Math.ceil(items.length / fit);
  const base = Math.floor(items.length / columns);
  const extra = items.length % columns;
  const result: T[][] = [];
  let start = 0;
  for (let c = 0; c < columns; c++) {
    // The first columns take the odd ones out, so no column is left with a single button when the others hold three.
    const size = base + (c < extra ? 1 : 0);
    result.push(items.slice(start, start + size));
    start += size;
  }
  return result;
}

interface Props {
  readonly buttons: readonly ReactElement[];
  /** Room from the top of the first button to the bottom of the screen area it may use. Unset: one column. */
  readonly availableHeight?: number;
  /** Where it sits (absolute, from the top and the right edge), set by the screen. */
  readonly style?: StyleProp<ViewStyle>;
  /** How wide the columns came out, so the screen can keep its other cards clear of them. */
  readonly onWidth?: (width: number) => void;
}

/**
 * The round buttons over the map, in one column on a phone held upright and in as many as the height needs on a phone on its side.
 * The first column is the one nearest the right edge and a second grows to the left of it.
 */
export function ButtonColumns({ buttons, availableHeight, style, onWidth }: Props) {
  const columns = splitIntoColumns(buttons, availableHeight);
  return (
    <View
      style={[styles.row, style]}
      pointerEvents="box-none"
      onLayout={(e) => onWidth?.(e.nativeEvent.layout.width)}
    >
      {columns.map((column, index) => (
        <View key={index} style={styles.column} pointerEvents="box-none">
          {column}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row-reverse',
    gap: ROUND_BUTTON_GAP,
    alignItems: 'flex-start',
  },
  column: { gap: ROUND_BUTTON_GAP, alignItems: 'flex-end' },
});
