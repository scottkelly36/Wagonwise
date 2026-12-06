import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { entryTimeText } from '../lib/shift-entries';
import { useThemeColors, type ThemeColors } from '../theme/colors';
import { radius } from '../theme/tokens';

interface Props {
  readonly label: string;
  readonly value: Date;
  readonly onChange: (value: Date) => void;
  /** The latest time that can be picked. */
  readonly maximum?: Date;
  /** Each part gets `${testID}-...`. */
  readonly testID: string;
}

/**
 * A day and a time to pick. iPhone has one control for both; Android picks the day, then the time, one after the other.
 * Nothing is typed, so no time can be mistyped.
 */
export function DateTimeField({ label, value, onChange, maximum, testID }: Props) {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [step, setStep] = useState<'closed' | 'date' | 'time'>('closed');
  const [day, setDay] = useState(value);

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <DateTimePicker
          value={value}
          mode="datetime"
          display="compact"
          {...(maximum === undefined ? {} : { maximumDate: maximum })}
          onChange={(event: DateTimePickerEvent, picked?: Date) => {
            if (event.type === 'set' && picked !== undefined) onChange(picked);
          }}
          testID={`${testID}-picker`}
        />
      </View>
    );
  }

  const picked = (event: DateTimePickerEvent, chosen?: Date): void => {
    if (event.type !== 'set' || chosen === undefined) {
      setStep('closed');
      return;
    }
    if (step === 'date') {
      setDay(chosen);
      setStep('time');
      return;
    }
    const combined = new Date(day);
    combined.setHours(chosen.getHours(), chosen.getMinutes(), 0, 0);
    setStep('closed');
    onChange(combined);
  };

  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={styles.value}
        onPress={() => {
          setDay(value);
          setStep('date');
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${entryTimeText(value.getTime())}. Change`}
        testID={`${testID}-button`}
      >
        <Text style={styles.valueText}>{entryTimeText(value.getTime())}</Text>
      </TouchableOpacity>
      {step !== 'closed' && (
        <DateTimePicker
          value={step === 'date' ? value : day}
          mode={step}
          is24Hour
          {...(maximum === undefined ? {} : { maximumDate: maximum })}
          onChange={picked}
          testID={`${testID}-picker`}
        />
      )}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    label: { fontSize: 16, fontWeight: '700', color: colors.text },
    value: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: radius.badge,
      backgroundColor: colors.surface,
      justifyContent: 'center',
    },
    valueText: { fontSize: 16, color: colors.text },
  });
}
