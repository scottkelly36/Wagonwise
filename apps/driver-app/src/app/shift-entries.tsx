import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateTimeField } from '../components/date-time-field';
import { ScreenHeader } from '../components/ui/screen-header';
import { SegmentedControl } from '../components/ui/segmented-control';
import { durationText, type ActivityKind } from '../lib/driver-hours';
import { ACTIVITY_LABELS, entryTimeText } from '../lib/shift-entries';
import { useShiftStore } from '../state/shift-store';
import { useThemeColors, type ThemeColors } from '../theme/colors';
import { cardStyle, radius } from '../theme/tokens';

const KINDS: readonly ActivityKind[] = ['driving', 'other_work', 'break', 'rest'];
const OPTIONS = KINDS.map((key) => ({ key, label: ACTIVITY_LABELS[key] }));

const MINUTE = 60_000;
const minuteNow = (): number => Math.floor(Date.now() / MINUTE) * MINUTE;

interface Form {
  /** Where the entry is in the log, or undefined for a new one. */
  readonly index?: number;
  readonly kind: ActivityKind;
  readonly start: Date;
  /** Undefined for the activity going on now, which has no end to pick. */
  readonly end?: Date | undefined;
}

/**
 * What the driving-hours clock is working from, one entry per line. The driver can fix a wrong one (a test route that counted as
 * driving, say), delete it, or add something they did not record. It is a guide: the tachograph is the legal record, and nothing
 * here leaves the phone.
 */
export default function ShiftEntriesScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const log = useShiftStore((s) => s.log);
  const { addEntry, updateEntry, removeEntry, clear } = useShiftStore();
  const [form, setForm] = useState<Form | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  // Newest first, each keeping its place in the log.
  const rows = log.map((entry, index) => ({ entry, index })).reverse();

  const startNew = (): void => {
    const end = minuteNow();
    setProblem(undefined);
    setForm({ kind: 'driving', start: new Date(end - 60 * MINUTE), end: new Date(end) });
  };

  const edit = (index: number): void => {
    const entry = log[index];
    if (entry === undefined) return;
    setProblem(undefined);
    setForm({
      index,
      kind: entry.kind,
      start: new Date(entry.start),
      end: entry.end === undefined ? undefined : new Date(entry.end),
    });
  };

  const save = async (): Promise<void> => {
    if (form === undefined) return;
    const start = form.start.getTime();
    const end = form.end?.getTime();
    const why =
      form.index === undefined
        ? await addEntry({ kind: form.kind, start, end: end ?? start })
        : await updateEntry(form.index, { kind: form.kind, start, end });
    setProblem(why);
    if (why === undefined) setForm(undefined);
  };

  const askToDelete = (index: number): void => {
    Alert.alert(
      'Delete this entry?',
      'It will no longer count towards your hours. Do this only for something that did not really happen, such as a test route.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void removeEntry(index);
            setForm(undefined);
          },
        },
      ],
    );
  };

  const askToClear = (): void => {
    Alert.alert(
      'Clear everything recorded?',
      'This removes every entry on this phone, including the weekly and fortnightly totals the app counts from them. Your choice of rules stays. It cannot be undone.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Clear everything',
          style: 'destructive',
          onPress: () => {
            void clear();
            setForm(undefined);
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="Recent entries" subtitle="Advice only" fallbackHref="/hours" />
        <Text style={styles.note}>
          The driving-hours clock counts from these. Fix one that is wrong, delete one that did not
          really happen (a test route, say), or add something you did not record. Put in only what
          really happened: your tachograph is the legal record.
        </Text>

        {form === undefined ? (
          <TouchableOpacity
            style={styles.button}
            onPress={startNew}
            accessibilityRole="button"
            testID="entry-add"
          >
            <Text style={styles.buttonText}>Add an entry</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.card} testID="entry-form">
            <Text style={styles.heading}>
              {form.index === undefined ? 'Add an entry' : 'Change this entry'}
            </Text>
            <SegmentedControl
              options={OPTIONS}
              value={form.kind}
              onChange={(kind) => setForm({ ...form, kind })}
              testIDPrefix="entry-kind"
              compact
            />
            <DateTimeField
              label="From"
              value={form.start}
              onChange={(start) => setForm({ ...form, start })}
              maximum={new Date()}
              testID="entry-start"
            />
            {form.end === undefined ? (
              <Text style={styles.line}>Still going on now.</Text>
            ) : (
              <DateTimeField
                label="To"
                value={form.end}
                onChange={(end) => setForm({ ...form, end })}
                maximum={new Date()}
                testID="entry-end"
              />
            )}
            {problem !== undefined && (
              <Text style={styles.error} testID="entry-problem">
                {problem}
              </Text>
            )}
            <TouchableOpacity
              style={styles.button}
              onPress={() => void save()}
              accessibilityRole="button"
              testID="entry-save"
            >
              <Text style={styles.buttonText}>Save</Text>
            </TouchableOpacity>
            <View style={styles.twoLinks}>
              <TouchableOpacity
                onPress={() => setForm(undefined)}
                accessibilityRole="button"
                testID="entry-cancel"
              >
                <Text style={styles.link}>Cancel</Text>
              </TouchableOpacity>
              {form.index !== undefined && (
                <TouchableOpacity
                  onPress={() => askToDelete(form.index as number)}
                  accessibilityRole="button"
                  testID="entry-delete"
                >
                  <Text style={styles.danger}>Delete this entry</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {rows.length === 0 ? (
          <Text style={styles.line} testID="entries-empty">
            Nothing is recorded on this phone.
          </Text>
        ) : (
          rows.map(({ entry, index }) => (
            <TouchableOpacity
              key={`${entry.start}-${index}`}
              style={styles.row}
              onPress={() => edit(index)}
              accessibilityRole="button"
              testID={`entry-${index}`}
            >
              <Text style={styles.rowKind}>{ACTIVITY_LABELS[entry.kind]}</Text>
              <Text style={styles.line}>
                {entry.end === undefined
                  ? `From ${entryTimeText(entry.start)}, still going on`
                  : `${entryTimeText(entry.start)} to ${entryTimeText(entry.end)} (${durationText(entry.end - entry.start)})`}
              </Text>
            </TouchableOpacity>
          ))
        )}

        {rows.length > 0 && (
          <TouchableOpacity onPress={askToClear} accessibilityRole="button" testID="shift-clear">
            <Text style={styles.link}>Clear everything recorded on this phone</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.note}>
          Entries stay on this phone and are kept for 15 days. If you share your driving status with
          a company, it follows what is recorded here.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, gap: 14 },
    card: { ...cardStyle(colors), padding: 16, gap: 14 },
    heading: { fontSize: 18, fontWeight: '700', color: colors.text },
    row: { ...cardStyle(colors), padding: 14, gap: 4 },
    rowKind: { fontSize: 16, fontWeight: '700', color: colors.text },
    line: { fontSize: 15, color: colors.textSecondary },
    note: { fontSize: 13, color: colors.textDim },
    error: { fontSize: 15, fontWeight: '700', color: colors.danger },
    button: {
      minHeight: 52,
      borderRadius: radius.badge,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: { fontSize: 17, fontWeight: '700', color: colors.textOnAccent },
    twoLinks: { flexDirection: 'row', justifyContent: 'space-between' },
    link: { fontSize: 15, fontWeight: '700', color: colors.accentBlue },
    danger: { fontSize: 15, fontWeight: '700', color: colors.danger },
  });
}
