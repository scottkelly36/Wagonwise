import type { LaneArrowDto, LaneDto } from '@wagonwise/contracts/routing';
import { StyleSheet, View } from 'react-native';

import { Spoke } from './arrow';

const ANGLES: Readonly<Record<LaneArrowDto, number>> = {
  sharp_left: -135,
  left: -90,
  slight_left: -45,
  straight: 0,
  slight_right: 45,
  right: 90,
  sharp_right: 135,
  u_turn: -165,
  merge_left: -30,
  merge_right: 30,
};

const WORDS: Readonly<Record<LaneArrowDto, string>> = {
  sharp_left: 'sharp left',
  left: 'left',
  slight_left: 'slight left',
  straight: 'ahead',
  slight_right: 'slight right',
  right: 'right',
  sharp_right: 'sharp right',
  u_turn: 'U-turn',
  merge_left: 'merge left',
  merge_right: 'merge right',
};

/** "Lane 2 of 3", for a screen reader and for tests. */
export function lanesInWords(lanes: readonly LaneDto[]): string {
  const use = lanes.flatMap((l, i) => (l.use ? [`${i + 1} (${WORDS[l.use]})`] : []));
  return `Use lane ${use.join(' and ')} of ${lanes.length}, counting from the left`;
}

// Solid colours: see-through ones show a seam where an arrow's parts overlap.
const ON = '#FFFFFF';
const OFF = '#66738F';
const OTHER_ARROW = '#8D99B3';

/** One lane: its painted arrows on a common stem. A lane to be in is bright, and so is the arrow to follow. */
function Lane({ lane, height }: { readonly lane: LaneDto; readonly height: number }) {
  const width = height * 0.95;
  const x = width / 2;
  const y = height * 0.58;
  const thickness = Math.max(3, height * 0.11);
  const used = lane.use !== undefined;
  // An unmarked lane still shows as a lane: a plain stem.
  const arrows = lane.arrows.length === 0 ? [] : lane.arrows;
  // The arrow to follow is drawn last, on top of the others.
  const ordered = [...arrows].sort((a, b) => Number(a === lane.use) - Number(b === lane.use));
  return (
    <View
      style={[styles.lane, used && styles.laneUsed, { width: width + 4, height: height + 4 }]}
      testID={used ? 'lane-use' : 'lane-other'}
    >
      <View style={{ width, height }}>
        {ordered.map((arrow) => (
          <Spoke
            key={arrow}
            angle={ANGLES[arrow]}
            x={x}
            y={y}
            length={height * 0.46}
            thickness={thickness}
            color={arrow === lane.use ? ON : used ? OTHER_ARROW : OFF}
          />
        ))}
        <View
          style={{
            position: 'absolute',
            left: x - thickness / 2,
            top: y - 1,
            width: thickness,
            height: height - y + 1,
            backgroundColor: used ? ON : OFF,
          }}
        />
      </View>
    </View>
  );
}

interface Props {
  readonly lanes: readonly LaneDto[];
  readonly height: number;
}

/** The lanes across the road, left to right, with the ones to be in lit. */
export function LaneStrip({ lanes, height }: Props) {
  return (
    <View
      style={styles.row}
      testID="lane-strip"
      accessible
      accessibilityLabel={lanesInWords(lanes)}
    >
      {lanes.map((lane, i) => (
        <Lane key={i} lane={lane} height={height} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  lane: { alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  laneUsed: { backgroundColor: 'rgba(255, 255, 255, 0.16)' },
});
