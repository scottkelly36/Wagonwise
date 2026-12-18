import { StyleSheet, View, type ColorValue } from 'react-native';

/**
 * Arrows drawn from plain views, so a lane can carry any mix of them and a roundabout's exit can point the way it really does.
 * No drawing library: one would be a native module, and these are straight lines and triangles.
 */

interface SpokeProps {
  /** Degrees clockwise from straight up. */
  readonly angle: number;
  /** Where the spoke turns, in the parent's coordinates. */
  readonly x: number;
  readonly y: number;
  /** From the turning point to the tip of the head. */
  readonly length: number;
  /** Left clear at the turning point, for a ring to sit in. */
  readonly from?: number;
  readonly thickness: number;
  readonly color: ColorValue;
  readonly testID?: string;
}

/** A line out from a point with an arrow head on its end. */
export function Spoke({ angle, x, y, length, from = 0, thickness, color, testID }: SpokeProps) {
  const head = thickness * 2.6;
  const headHeight = head * 0.85;
  return (
    // A square centred on the turning point, so turning it turns the arrow about that point.
    <View
      testID={testID}
      style={[
        styles.spoke,
        {
          left: x - length,
          top: y - length,
          width: length * 2,
          height: length * 2,
          transform: [{ rotate: `${angle}deg` }],
        },
      ]}
    >
      <View
        style={{
          position: 'absolute',
          left: length - thickness / 2,
          top: headHeight - 1,
          width: thickness,
          height: Math.max(0, length - from - headHeight + 1),
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: length - head / 2,
          top: 0,
          width: 0,
          height: 0,
          borderLeftWidth: head / 2,
          borderRightWidth: head / 2,
          borderBottomWidth: headHeight,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  spoke: { position: 'absolute' },
});
