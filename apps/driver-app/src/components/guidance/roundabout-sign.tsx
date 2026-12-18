import { StyleSheet, Text, View, type ColorValue } from 'react-native';

import { Spoke } from './arrow';

/** An exit nearly straight back is drawn just beside the way in, or the two would sit on top of each other. */
const MAX_DRAWN_DEG = 150;

interface Props {
  readonly exit: number | undefined;
  /** Which way the exit points from the way in: 0 straight on, negative left. Unknown draws the ring and number only. */
  readonly turnDeg: number | undefined;
  readonly size: number;
  readonly color: ColorValue;
  readonly exitColor: ColorValue;
}

/** A roundabout seen from above: in from the bottom, the exit number in the middle, and an arrow where it leaves. */
export function RoundaboutSign({ exit, turnDeg, size, color, exitColor }: Props) {
  const centre = size / 2;
  // A small ring and a long arm, so the exit arrow is plainly an arm off the roundabout and not a loose arrow head.
  const radius = size * 0.25;
  const centreY = size * 0.55;
  const thickness = Math.max(3, size * 0.09);
  const drawn =
    turnDeg === undefined ? undefined : Math.max(-MAX_DRAWN_DEG, Math.min(MAX_DRAWN_DEG, turnDeg));
  return (
    <View style={{ width: size, height: size }} testID="roundabout-sign">
      <View
        style={{
          position: 'absolute',
          left: centre - thickness / 2,
          top: centreY + radius - 1,
          width: thickness,
          height: size - centreY - radius + 1,
          backgroundColor: color,
        }}
      />
      {drawn !== undefined && (
        <Spoke
          testID="roundabout-exit-arrow"
          angle={drawn}
          x={centre}
          y={centreY}
          from={radius - 1}
          length={size * 0.56}
          thickness={thickness}
          color={exitColor}
        />
      )}
      <View
        style={[
          styles.ring,
          {
            left: centre - radius,
            top: centreY - radius,
            width: radius * 2,
            height: radius * 2,
            borderRadius: radius,
            borderWidth: thickness,
            borderColor: color,
          },
        ]}
      >
        {exit !== undefined && (
          <Text style={[styles.exit, { fontSize: radius * 1.1, color }]} allowFontScaling={false}>
            {exit}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  exit: { fontWeight: '900', includeFontPadding: false },
});
